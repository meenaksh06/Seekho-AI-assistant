import {
  extractEquationFromQuestion,
  isSolvedForm,
  parseEquation,
  sameSolutionSet,
  solveEquation,
  solvedValue,
  substitutionCheck,
  tryParseEquation,
  type ParsedEquation,
} from "../math/equation";
import { toLatex } from "../math/format";
import { formatNumber } from "../math/polynomial";
import { describeTransition, firstCorrectNextLine, workedSolution } from "../math/solver";
import { classifyTransformation } from "./classify";
import { explainMistake } from "./explain";
import { categoryFor, type Diagnosis, type MistakeDetail, type TraceStep } from "./types";

export interface DiagnoseInput {
  question: string;
  steps: Array<{ text: string; ocrConfidence?: number }>;
}

const squash = (s: string) => s.replace(/\s+/g, "").replace(/[.]+$/, "").toLowerCase();

function describeValidStep(prev: ParsedEquation, currText: string): string {
  try {
    const t = describeTransition(prev.cleaned, currText, false);
    switch (t.op) {
      case "expand":
        return "Expanded the bracket correctly.";
      case "subtract":
        return `Subtracted ${formatNumber(t.operand ?? 0)} from both sides — balanced.`;
      case "add":
        return `Added ${formatNumber(t.operand ?? 0)} to both sides — balanced.`;
      case "divide":
        return `Divided both sides by ${formatNumber(t.operand ?? 1)} — balanced.`;
      case "move_variable":
        return "Collected the variable terms on one side — balanced.";
      default:
        return "Valid step — same solution as the line before.";
    }
  } catch {
    return "Valid step — same solution as the line before.";
  }
}

/** How many canonical steps lie between prev and a solved line — used to flag big jumps. */
function stepsCompressed(prev: ParsedEquation): number {
  return workedSolution(prev).lines.length;
}

/**
 * The heart of Mistake Lab: walk the student's chain of reasoning and find the
 * EARLIEST transformation that changes the solution set. Every judgement here
 * is deterministic — no language model decides what is mathematically right.
 */
export function diagnose(input: DiagnoseInput): Diagnosis {
  const question = input.question.trim();
  const issues: string[] = [];
  const extracted = extractEquationFromQuestion(question);
  const rawSteps = input.steps.map((s) => ({ ...s, text: s.text.trim() })).filter((s) => s.text.length > 0);

  let questionEq: ParsedEquation | null = null;
  if (extracted) {
    questionEq = tryParseEquation(extracted.equation);
    if (extracted.ambiguous) {
      const firstStep = rawSteps[0] ? tryParseEquation(rawSteps[0].text) : null;
      const matching = firstStep
        ? extracted.all.map((e) => tryParseEquation(e)).find(
            (e) => e && sameSolutionSet(solveEquation(e), solveEquation(firstStep)) === true,
          )
        : null;
      if (matching) {
        questionEq = matching;
        issues.push(`The question contains more than one equation; I matched it to your first line (${matching.cleaned}).`);
      } else {
        issues.push("The question contains more than one equation and I can't tell which one you solved. Please confirm the question.");
        return emptyDiagnosis(question, rawSteps, issues, extracted.equation);
      }
    }
  }
  if (!questionEq) {
    const first = rawSteps[0] ? tryParseEquation(rawSteps[0].text) : null;
    if (first) {
      issues.push("I couldn't find an equation in the question text, so I'm treating your first line as the problem.");
    } else {
      issues.push("I couldn't find an equation to check. Please type the question as an equation, e.g. 2(x + 3) = 14.");
      return emptyDiagnosis(question, rawSteps, issues, null);
    }
  }

  const variable = questionEq?.variable ?? tryParseEquation(rawSteps[0].text)?.variable ?? "x";
  const steps: TraceStep[] = [];
  let prev: ParsedEquation | null = questionEq;
  let firstErrorIndex: number | null = null;
  let mistake: MistakeDetail | null = null;
  let gapBeforeError = false;
  let lastParsed: ParsedEquation | null = null;
  let lastParsedIndex = -1;

  for (let i = 0; i < rawSteps.length; i++) {
    const raw = rawSteps[i];
    const base = { index: i, text: raw.text, latex: toLatex(raw.text), ocrConfidence: raw.ocrConfidence };
    const curr = tryParseEquation(raw.text, variable);
    if (!curr) {
      steps.push({ ...base, status: "unverifiable", note: "I couldn't read this line as an equation, so I haven't checked it." });
      if (firstErrorIndex === null) gapBeforeError = true;
      continue;
    }
    lastParsed = curr;
    lastParsedIndex = i;
    if (!prev) {
      steps.push({ ...base, status: "given", note: "Starting equation." });
      prev = curr;
      continue;
    }
    const result = classifyTransformation(prev, curr);
    if (result.valid === null) {
      steps.push({ ...base, status: "unverifiable", note: "This step is beyond what the verifier can check (degree > 2)." });
      if (firstErrorIndex === null) gapBeforeError = true;
      prev = curr;
      continue;
    }
    if (result.valid) {
      if (i === 0 && questionEq && squash(raw.text) === squash(questionEq.cleaned)) {
        steps.push({ ...base, status: "given", note: "Question copied correctly." });
      } else if (firstErrorIndex !== null) {
        steps.push({
          ...base,
          status: "carried_forward",
          note: `Valid algebra — but it builds on the change in step ${firstErrorIndex + 1}, so it inherits that error.`,
        });
      } else if (isSolvedForm(curr) && !isSolvedForm(prev) && stepsCompressed(prev) >= 3) {
        steps.push({
          ...base,
          status: "needs_attention",
          note: "Correct, but several steps happened at once. Writing them out helps you catch slips.",
        });
      } else {
        steps.push({ ...base, status: "correct", note: describeValidStep(prev, raw.text) });
      }
      prev = curr;
      continue;
    }

    // Invalid transformation
    if (firstErrorIndex === null) {
      firstErrorIndex = i;
      const isCopy = i === 0 && prev === questionEq;
      const errorType = isCopy ? "copy_error" : result.errorType;
      const expectedLine = isCopy ? questionEq!.cleaned : firstCorrectNextLine(prev.cleaned);
      const exp = explainMistake(errorType, result.info, prev.cleaned, curr.cleaned, expectedLine, variable);
      mistake = {
        stepIndex: i,
        fromLine: prev.cleaned,
        toLine: curr.cleaned,
        expectedLine,
        errorType,
        category: categoryFor(errorType, result.info),
        confidence: isCopy ? 0.9 : result.confidence,
        ...exp,
        info: result.info,
        explanationSource: "template",
      };
      steps.push({ ...base, status: "incorrect", note: exp.headline });
    } else {
      steps.push({
        ...base,
        status: "incorrect",
        note: "This line also changes the solution — but fix the first change before worrying about this one.",
      });
    }
    prev = curr;
  }

  // Final answer + verdict
  let studentAnswer: Diagnosis["studentAnswer"] = null;
  const finalEq: ParsedEquation | null = lastParsed;
  if (finalEq && isSolvedForm(finalEq)) {
    const value = solvedValue(finalEq);
    const check = questionEq && value !== null ? substitutionCheck(questionEq, value) : null;
    studentAnswer = { text: finalEq.cleaned, value, check: check?.text ?? null, holds: check?.holds ?? null };
  }

  const unverifiableCount = steps.filter((s) => s.status === "unverifiable").length;
  let verdict: Diagnosis["verdict"];
  if (firstErrorIndex !== null) verdict = "incorrect";
  else if (steps.length === 0 || unverifiableCount === steps.length) verdict = "cannot_verify";
  else if (studentAnswer && studentAnswer.holds === false) verdict = "cannot_verify";
  else if (!finalEq || !isSolvedForm(finalEq)) verdict = "incomplete";
  else if (unverifiableCount > 0) verdict = "cannot_verify";
  else verdict = "correct";

  if (verdict === "incomplete" && finalEq && lastParsedIndex >= 0) {
    const fromLine = finalEq.cleaned;
    const nextLine = firstCorrectNextLine(fromLine);
    const exp = explainMistake("missing_step", {}, fromLine, fromLine, nextLine, variable);
    mistake = {
      stepIndex: lastParsedIndex,
      fromLine,
      toLine: fromLine,
      expectedLine: nextLine,
      errorType: "missing_step",
      category: null,
      confidence: 0.95,
      ...exp,
      info: {},
      explanationSource: "template",
    };
    steps[lastParsedIndex] = { ...steps[lastParsedIndex], status: "needs_attention", note: exp.headline };
  }
  if (verdict === "cannot_verify" && unverifiableCount > 0) {
    issues.push("Some lines couldn't be checked. Please re-type them so I don't have to guess.");
  }

  const startEq = questionEq ?? (rawSteps[0] ? tryParseEquation(rawSteps[0].text) : null);
  let correctPath: Diagnosis["correctPath"] = null;
  if (startEq) {
    const ws = workedSolution(startEq);
    const check = ws.values.length === 1 ? substitutionCheck(startEq, ws.values[0]) : null;
    correctPath = {
      startLine: startEq.cleaned,
      lines: ws.lines,
      answerText: ws.answerText,
      values: ws.values,
      verified: ws.verified && (check ? check.holds : ws.values.length > 0),
      check: check ? `${check.text} ✓` : null,
    };
  }

  const minOcr = Math.min(1, ...rawSteps.slice(0, (firstErrorIndex ?? rawSteps.length - 1) + 1).map((s) => s.ocrConfidence ?? 1));
  const localizationConfidence =
    verdict === "cannot_verify" ? 0.3 : Number(((gapBeforeError ? 0.6 : 0.97) * minOcr).toFixed(2));

  return {
    question,
    equation: questionEq?.cleaned ?? startEq?.cleaned ?? null,
    variable,
    verdict,
    steps,
    firstErrorIndex,
    mistake,
    correctPath,
    studentAnswer,
    issues,
    localizationConfidence,
  };
}

function emptyDiagnosis(
  question: string,
  rawSteps: Array<{ text: string; ocrConfidence?: number }>,
  issues: string[],
  equation: string | null,
): Diagnosis {
  return {
    question,
    equation,
    variable: "x",
    verdict: "cannot_verify",
    steps: rawSteps.map((s, i) => ({
      index: i,
      text: s.text,
      latex: toLatex(s.text),
      status: "unverifiable",
      note: "Not checked — the question needs confirming first.",
      ocrConfidence: s.ocrConfidence,
    })),
    firstErrorIndex: null,
    mistake: null,
    correctPath: null,
    studentAnswer: null,
    issues,
    localizationConfidence: 0.2,
  };
}

/** Re-export for convenience. */
export { parseEquation };
