/**
 * A small, dependency-free parser for school algebra.
 *
 * It produces an AST (so we can reason about *structure* — e.g. "was the 2
 * applied to every term of this bracket?") and evaluates that AST into a
 * single-variable polynomial (so we can reason about *meaning* — e.g. "do these
 * two equations have the same solution set?").
 */

export type Node =
  | { type: "num"; value: number }
  | { type: "var"; name: string }
  | { type: "add"; terms: Node[] }
  | { type: "neg"; arg: Node }
  | { type: "mul"; factors: Node[] }
  | { type: "div"; num: Node; den: Node }
  | { type: "pow"; base: Node; exp: Node }
  | { type: "group"; inner: Node };

export class MathParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MathParseError";
  }
}

type Token =
  | { kind: "num"; value: number }
  | { kind: "var"; name: string }
  | { kind: "op"; op: "+" | "-" | "*" | "/" | "^" }
  | { kind: "lparen" }
  | { kind: "rparen" };

/** Normalise the many ways students (and OCR) write maths symbols. */
export function normaliseMathText(input: string): string {
  return input
    .replace(/[−–—]/g, "-")
    .replace(/[×·⋅∙✕]/g, "*")
    .replace(/÷/g, "/")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/[\[{]/g, "(")
    .replace(/[\]}]/g, ")")
    .replace(/\\cdot|\\times/g, "*")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(input: string): Token[] {
  const src = normaliseMathText(input);
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === " ") {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const raw = src.slice(i, j);
      if ((raw.match(/\./g) ?? []).length > 1 || raw === ".") {
        throw new MathParseError(`Malformed number "${raw}"`);
      }
      tokens.push({ kind: "num", value: parseFloat(raw) });
      i = j;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      tokens.push({ kind: "var", name: ch.toLowerCase() });
      i++;
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
      tokens.push({ kind: "op", op: ch });
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "rparen" });
      i++;
      continue;
    }
    throw new MathParseError(`Unexpected character "${ch}"`);
  }
  return tokens;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  parse(): Node {
    if (this.tokens.length === 0) throw new MathParseError("Empty expression");
    const node = this.expr();
    if (this.pos < this.tokens.length) {
      throw new MathParseError("Unexpected trailing input");
    }
    return node;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private isOp(tok: Token | undefined, op: string): boolean {
    return !!tok && tok.kind === "op" && tok.op === op;
  }

  private expr(): Node {
    const terms: Node[] = [this.term()];
    while (this.isOp(this.peek(), "+") || this.isOp(this.peek(), "-")) {
      const tok = this.tokens[this.pos++] as { kind: "op"; op: string };
      const rhs = this.term();
      terms.push(tok.op === "-" ? { type: "neg", arg: rhs } : rhs);
    }
    return terms.length === 1 ? terms[0] : { type: "add", terms };
  }

  private term(): Node {
    let node = this.unary();
    for (;;) {
      const tok = this.peek();
      if (this.isOp(tok, "*")) {
        this.pos++;
        node = mulOf(node, this.unary());
      } else if (this.isOp(tok, "/")) {
        this.pos++;
        node = { type: "div", num: node, den: this.unary() };
      } else if (tok && (tok.kind === "var" || tok.kind === "lparen" || tok.kind === "num")) {
        // Implicit multiplication: 2x, 2(x+3), (x+1)(x+2), x(x+1)
        node = mulOf(node, this.power());
      } else {
        return node;
      }
    }
  }

  private unary(): Node {
    if (this.isOp(this.peek(), "-")) {
      this.pos++;
      return { type: "neg", arg: this.unary() };
    }
    if (this.isOp(this.peek(), "+")) {
      this.pos++;
      return this.unary();
    }
    return this.power();
  }

  private power(): Node {
    const base = this.primary();
    if (this.isOp(this.peek(), "^")) {
      this.pos++;
      return { type: "pow", base, exp: this.unary() };
    }
    return base;
  }

  private primary(): Node {
    const tok = this.tokens[this.pos++];
    if (!tok) throw new MathParseError("Unexpected end of expression");
    if (tok.kind === "num") return { type: "num", value: tok.value };
    if (tok.kind === "var") return { type: "var", name: tok.name };
    if (tok.kind === "lparen") {
      const inner = this.expr();
      const close = this.tokens[this.pos++];
      if (!close || close.kind !== "rparen") throw new MathParseError("Missing closing bracket");
      return { type: "group", inner };
    }
    throw new MathParseError("Unexpected symbol");
  }
}

function mulOf(a: Node, b: Node): Node {
  const factors = [...(a.type === "mul" ? a.factors : [a]), ...(b.type === "mul" ? b.factors : [b])];
  return { type: "mul", factors };
}

export function parseExpression(text: string): Node {
  return new Parser(tokenize(text)).parse();
}

export function collectVariables(node: Node, into = new Set<string>()): Set<string> {
  switch (node.type) {
    case "var":
      into.add(node.name);
      break;
    case "num":
      break;
    case "add":
      node.terms.forEach((t) => collectVariables(t, into));
      break;
    case "mul":
      node.factors.forEach((t) => collectVariables(t, into));
      break;
    case "neg":
      collectVariables(node.arg, into);
      break;
    case "div":
      collectVariables(node.num, into);
      collectVariables(node.den, into);
      break;
    case "pow":
      collectVariables(node.base, into);
      collectVariables(node.exp, into);
      break;
    case "group":
      collectVariables(node.inner, into);
      break;
  }
  return into;
}

export function containsGroup(node: Node): boolean {
  switch (node.type) {
    case "group":
      return true;
    case "num":
    case "var":
      return false;
    case "add":
      return node.terms.some(containsGroup);
    case "mul":
      return node.factors.some(containsGroup);
    case "neg":
      return containsGroup(node.arg);
    case "div":
      return containsGroup(node.num) || containsGroup(node.den);
    case "pow":
      return containsGroup(node.base) || containsGroup(node.exp);
  }
}
