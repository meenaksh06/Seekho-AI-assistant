import { extractEquationFromQuestion, tryParseEquation, type ParsedEquation } from "../math/equation";
import { parseExpression } from "../math/parser";
import { polyEquals, toPoly, type Poly } from "../math/polynomial";

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90, hundred: 100,
};

/** Make a free-text student reply easier to reason about, without changing its meaning. */
export function normaliseReply(text: string): string {
  let s = ` ${text.toLowerCase()} `
    .replace(/[‘’]/g, "'")
    .replace(/[−–—]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/");
  s = s.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[- ](one|two|three|four|five|six|seven|eight|nine)\b/g, (_, t, u) =>
    String(NUMBER_WORDS[t] + NUMBER_WORDS[u]),
  );
  s = s.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b/g, (w) =>
    String(NUMBER_WORDS[w]),
  );
  s = s
    .replace(/\bmultiplied by\b/g, " * ")
    .replace(/\bdivided by\b/g, " / ")
    .replace(/\btimes\b/g, " * ")
    .replace(/\bplus\b/g, " + ")
    .replace(/\bequals\b|\bis equal to\b/g, " = ")
    .replace(/(\d)\s+([a-z])\b(?!\w)/g, "$1$2") // "2 x" -> "2x"
    .replace(/\s+/g, " ");
  return s.trim();
}

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchesAny(text: string, patterns: string[]): string | null {
  for (const p of patterns) {
    try {
      if (new RegExp(p, "i").test(text)) return p;
    } catch {
      /* ignore malformed pattern */
    }
  }
  return null;
}

const CONFUSION_PATTERNS = [
  "\\b(don'?t|do not|dont|didn'?t|did not|can'?t|cannot) (really )?(understand|get|know|see|follow)",
  "\\bconfus",
  "\\bno idea\\b",
  "\\bnot sure\\b",
  "\\bidk\\b",
  "\\bi'?m lost\\b",
  "\\bhuh\\b",
  "\\bwhat do you mean\\b",
  "^\\s*why\\s*\\??\\s*$",
  "^\\s*\\?+\\s*$",
  "\\bexplain (it )?again\\b",
  "\\bmakes? no sense\\b",
];

export function detectConfusion(norm: string): boolean {
  return matchesAny(norm, CONFUSION_PATTERNS) !== null;
}

export function isHintRequest(norm: string): boolean {
  return /\b(hint|clue|help me|give me a hint|stuck)\b/.test(norm);
}

export function extractEquations(norm: string, variable: string): ParsedEquation[] {
  const found = extractEquationFromQuestion(norm.replace(/\bx\s*is\b/g, `${variable} =`));
  if (!found) return [];
  return found.all.map((e) => tryParseEquation(e, variable)).filter((e): e is ParsedEquation => !!e);
}

export function extractNumbers(norm: string): number[] {
  return (norm.match(/-?\d+(?:\.\d+)?(?:\/\d+)?/g) ?? []).map((m) => {
    if (m.includes("/")) {
      const [a, b] = m.split("/").map(Number);
      return a / b;
    }
    return Number(m);
  });
}

/** Find the longest maths-looking chunk in a reply and evaluate it as a polynomial. */
export function extractExpressionPoly(norm: string, variable: string): Poly | null {
  const chunks = norm.match(/[0-9a-z+\-*/^(). ]+/g) ?? [];
  const candidates = chunks
    .flatMap((c) => c.split(/\b(?:and|so|then|it|is|that|thats|that's|would|be|i|think|get|you)\b/))
    .map((c) => c.trim())
    .filter((c) => /[0-9]/.test(c) && /[+\-*]/.test(c))
    .sort((a, b) => b.length - a.length);
  for (const c of candidates) {
    try {
      return toPoly(parseExpression(c), variable);
    } catch {
      /* try next */
    }
  }
  return null;
}

export function expressionEquals(norm: string, expression: string, variable: string): boolean {
  const p = extractExpressionPoly(norm, variable);
  if (!p) return false;
  try {
    return polyEquals(p, toPoly(parseExpression(expression), variable));
  } catch {
    return false;
  }
}

/** Does the reply mention a term like "2x" or "6" as a standalone token? */
export function mentionsTerm(norm: string, term: string): boolean {
  const compact = term.replace(/\s+/g, "");
  const m = compact.match(/^(-?\d+(?:\.\d+)?)?([a-z])?$/);
  if (!m) return norm.replace(/\s+/g, "").includes(compact);
  const [, num, v] = m;
  if (num && v) return new RegExp(`(?<![\\d.])${escapeRegex(num)}\\s*\\*?\\s*${v}(?![a-z])`).test(norm);
  if (num) return new RegExp(`(?<![\\d.a-z])${escapeRegex(num)}(?![\\d.])`).test(norm);
  if (v) return new RegExp(`(?<![a-z])${v}(?![a-z])`).test(norm);
  return false;
}
