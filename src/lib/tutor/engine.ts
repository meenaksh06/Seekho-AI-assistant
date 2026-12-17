import { classifyTransformation } from "../diagnosis/classify";
import { explainMistake } from "../diagnosis/explain";
import type { Diagnosis } from "../diagnosis/types";
import {
  hasBrackets,
  isSolvedForm,
  parseEquation,
  sameSolutionSet,
  solveEquation,
  solvedValue,
  tryParseEquation,
  type ParsedEquation,
} from "../math/equation";
import { approxEqual, coeff, polyEquals } from "../math/polynomial";
import { buildCorrectPlan, buildLessonPlan } from "./plan";
import {
  detectConfusion,
  expressionEquals,
  extractEquations,
  extractNumbers,
  isHintRequest,
  matchesAny,
  mentionsTerm,
  normaliseReply,
} from "./text";
import {
  STRATEGY_LABEL,
  type CheckpointId,
  type Evaluation,
  type Expectation,
  type LessonPlan,
  type Strategy,
  type StrategyContent,
  type TutorMessage,
  type TutorSession,
  type TutorState,
} from "./types";

/* ------------------------------------------------------------------------ */
/* Session helpers                                                           */
/* ------------------------------------------------------------------------ */

function blankSession(plan: LessonPlan | null, profileId: string | null): TutorSession {
  return {
    plan,
    profileId,
    state: "DIAGNOSING",
    stateHistory: ["DIAGNOSING"],
    messages: [],
    checkpoint: "identify",
    guidedIndex: 0,
    activeStrategy: null,
    strategiesUsed: [],
    strategyMisses: 0,
    returnTo: null,
    practiceIndex: 0,
    practiceMisses: 0,
    scaffold: "light",
    hintLevels: {},
    counters: { confusion: 0, incorrect: 0, hints: 0, studentTurns: 0 },
    evidence: {
      identifiedIndependently: false,
      transferConfirmed: false,
      correctedStep: false,
      solvedIndependently: false,
      explanationQuality: "none",
      solutionRevealed: false,
    },
    unlockedLines: 0,
    conceptRevealed: false,
    completed: false,
    mastery: "not_yet",
    masteryNote: "",
  };
}

function setState(s: TutorSession, state: TutorState) {
  s.state = state;
  if (s.stateHistory[s.stateHistory.length - 1] !== state) s.stateHistory.push(state);
}

function say(s: TutorSession, text: string, extra: Partial<TutorMessage> = {}) {
  const trimmed = text.trim();
  if (!trimmed) return;
  const lastTutor = [...s.messages].reverse().find((m) => m.role === "tutor");
  // Guard: never post the identical tutor message twice in a row.
  if (lastTutor && lastTutor.text === trimmed && s.messages[s.messages.length - 1]?.role === "tutor") return;
  s.messages.push({ id: `m${s.messages.length + 1}`, role: "tutor", text: trimmed, tone: "question", ...extra });
}

function studentSays(s: TutorSession, text: string, evaluation?: string) {
  s.messages.push({ id: `m${s.messages.length + 1}`, role: "student", text: text.trim(), evaluation });
  s.counters.studentTurns++;
}

const totalLines = (s: TutorSession) => Math.max(0, (s.plan?.fullSolution.length ?? 1) - 1);
const unlock = (s: TutorSession, n: number) => (s.unlockedLines = Math.min(totalLines(s), Math.max(s.unlockedLines, n)));

function currentStrategy(s: TutorSession): StrategyContent | null {
  return s.plan?.strategies.find((x) => x.strategy === s.activeStrategy) ?? null;
}

export function promptKey(s: TutorSession): string {
  if (s.checkpoint === "strategy") return `strategy:${s.activeStrategy}`;
  if (s.checkpoint === "guided") return `guided:${s.guidedIndex}`;
  if (s.checkpoint === "practice") return `practice:${s.practiceIndex}`;
  return s.checkpoint;
}

export function hintKey(s: TutorSession): string {
  if (s.checkpoint === "solve") return `guided:${s.guidedIndex}`;
  return promptKey(s);
}

export function availableStrategies(s: TutorSession): Strategy[] {
  if (!s.plan || s.completed) return [];
  const list = s.plan.strategies.map((x) => x.strategy);
  if (s.plan.practice.length) list.push("guided_practice");
  return list;
}

/* ------------------------------------------------------------------------ */
/* Start                                                                     */
/* ------------------------------------------------------------------------ */

export interface StartOptions {
  profileId?: string | null;
  openerStyle?: "direct" | "gentle";
}

export function startSession(d: Diagnosis, opts: StartOptions = {}): TutorSession {
  const profileId = opts.profileId ?? null;

  if (d.verdict === "correct") {
    const s = blankSession(buildCorrectPlan(d), profileId);
    s.checkpoint = "explain";
    s.evidence.identifiedIndependently = true;
    s.evidence.correctedStep = true;
    s.evidence.solvedIndependently = true;
    s.unlockedLines = totalLines(s);
    say(s, `I checked every line — each one keeps exactly the same solution${d.correctPath?.check ? `, and ${d.correctPath.check}` : ""}.`, { tone: "check" });
    say(s, s.plan?.explain.questionLight ?? "Which step needed the most care?");
    setState(s, "WAITING_FOR_STUDENT");
    return s;
  }

  const plan = d.verdict === "cannot_verify" ? null : buildLessonPlan(d);
  const s = blankSession(plan, profileId);
  if (!plan) {
    s.checkpoint = "done";
    say(s, "I couldn't confidently check this working, so I won't guess at a mistake.", { tone: "note" });
    d.issues.forEach((issue) => say(s, issue, { tone: "note" }));
    setState(s, "WAITING_FOR_STUDENT");
    return s;
  }

  if (plan.skipIdentify) {
    s.checkpoint = "guided";
    s.guidedIndex = 0;
    s.evidence.identifiedIndependently = true;
    say(s, plan.openers.direct, { tone: "praise" });
    if (plan.guided[0]) say(s, plan.guided[0].prompt, { strategy: "socratic" });
  } else {
    s.checkpoint = "identify";
    say(s, opts.openerStyle === "gentle" ? plan.openers.gentle : plan.openers.direct, { strategy: "socratic" });
  }
  setState(s, "WAITING_FOR_STUDENT");
  return s;
}

/* ------------------------------------------------------------------------ */
/* Evaluation (deterministic — maths is never judged by a language model)    */
/* ------------------------------------------------------------------------ */

const det = (kind: Evaluation["kind"], evidence: string, extra: Partial<Evaluation> = {}): Evaluation => ({
  kind,
  source: "deterministic",
  evidence,
  ...extra,
});

function sidesMatch(eq: ParsedEquation, line: string | null): boolean {
  if (!line) return false;
  const target = tryParseEquation(line, eq.variable);
  if (!target) return false;
  return (
    (polyEquals(eq.lhs, target.lhs) && polyEquals(eq.rhs, target.rhs)) ||
    (polyEquals(eq.lhs, target.rhs) && polyEquals(eq.rhs, target.lhs))
  );
}

function equivalentTo(eq: ParsedEquation, line: string): boolean {
  const ref = tryParseEquation(line, eq.variable);
  return !!ref && sameSolutionSet(solveEquation(eq), solveEquation(ref)) === true;
}

/** Which guided step has the student already reached with this (valid) equation? -1 = final answer. */
function reachedGuidedIndex(plan: LessonPlan, eq: ParsedEquation, from: number): number | null {
  if (isSolvedForm(eq)) return -1;
  for (let j = plan.guided.length - 1; j >= from; j--) {
    if (sidesMatch(eq, plan.guided[j].to)) return j + 1 >= plan.guided.length ? -1 : j + 1;
  }
  return null;
}

export function evaluateExpectation(norm: string, exp: Expectation, confused: boolean, variable: string): Evaluation {
  switch (exp.type) {
    case "any":
      return confused ? det("confused", "Student expressed confusion") : det("correct", "Open response accepted");
    case "concept": {
      if (confused) return det("confused", "Student expressed confusion");
      const pos = matchesAny(norm, exp.patterns);
      const mis = exp.misconceptionPatterns ? matchesAny(norm, exp.misconceptionPatterns) : null;
      if (pos && !mis) return det("correct", `Matched concept evidence /${pos}/`);
      if (mis && !pos) return det("misconception", `Matched misconception /${mis}/`);
      if (pos && mis) return det("partial", "Mixed signals: concept and misconception both present");
      return det("unclear", "No concept evidence found");
    }
    case "terms": {
      if (expressionEquals(norm, exp.expression, variable)) return det("correct", `Expression equals ${exp.expression}`);
      const present = exp.terms.filter((t) => mentionsTerm(norm, t));
      if (present.length === exp.terms.length) return det("correct", `Mentions ${exp.terms.join(" and ")}`);
      if (exp.misconceptionExpression && expressionEquals(norm, exp.misconceptionExpression, variable)) {
        return det("misconception", `Restated ${exp.misconceptionExpression}`);
      }
      if (confused) return det("confused", "Student expressed confusion");
      if (present.length > 0) return det("partial", `Mentions ${present.join(", ")} only`);
      return /\d/.test(norm) ? det("incorrect", "Maths present but not the expected terms") : det("unclear", "No maths found");
    }
    case "number": {
      const nums = extractNumbers(norm);
      if (nums.length === 0) return confused ? det("confused", "Student expressed confusion") : det("unclear", "No number found");
      const last = nums[nums.length - 1];
      if (approxEqual(last, exp.value)) return det("correct", `Answered ${last}`);
      if (exp.misconception !== undefined && approxEqual(last, exp.misconception)) {
        return det("misconception", `Answered ${last} — the misconception value`);
      }
      return det("incorrect", `Answered ${last}, expected a different value`);
    }
  }
}

function wrongLineFeedback(plan: LessonPlan, fromLine: string, eq: ParsedEquation): string | undefined {
  const from = tryParseEquation(fromLine, plan.variable);
  if (!from) return undefined;
  const r = classifyTransformation(from, eq);
  if (r.valid !== false || r.errorType === "unclassified") return undefined;
  return explainMistake(r.errorType, r.info, from.cleaned, eq.cleaned, null, plan.variable).headline + ".";
}

export function evaluateReply(s: TutorSession, text: string): Evaluation {
  const plan = s.plan;
  const norm = normaliseReply(text);
  const confused = detectConfusion(norm);
  if (!plan) return det("unclear", "No active lesson");
  const x = plan.variable;
  if (isHintRequest(norm) && !/\d/.test(norm)) return det("hint_request", "Asked for a hint");

  switch (s.checkpoint) {
    case "identify": {
      // A student may answer the Socratic question by simply writing the fixed line.
      for (const eq of extractEquations(norm, x).reverse()) {
        if (equivalentTo(eq, plan.startLine)) {
          if (hasBrackets(eq)) break;
          const reached = sidesMatch(eq, plan.correctedLine) ? 0 : (reachedGuidedIndex(plan, eq, 0) ?? 0);
          return det("ahead", `Wrote a corrected line ${eq.cleaned}`, { reachedIndex: reached });
        }
        if (plan.wrongLine && equivalentTo(eq, plan.wrongLine)) return det("misconception", `Repeated ${eq.cleaned}`);
        return det("incorrect", `${eq.cleaned} changes the solution`, { feedback: wrongLineFeedback(plan, plan.startLine, eq) });
      }
      const ev = evaluateExpectation(norm, plan.identify.expect, confused, x);
      if (ev.kind === "unclear" && /\d/.test(norm)) return det("incorrect", "Maths present, but no evidence of the concept");
      return ev;
    }
    case "strategy": {
      const S = currentStrategy(s);
      return S ? evaluateExpectation(norm, S.expect, confused, x) : det("unclear", "No active strategy");
    }
    case "practice": {
      const item = plan.practice[s.practiceIndex];
      if (!item) return det("unclear", "No practice item");
      return evaluateExpectation(norm, { type: "number", value: item.answer, misconception: item.misconception }, confused, x);
    }
    case "fix_step": {
      const eqs = extractEquations(norm, x).reverse();
      for (const eq of eqs) {
        if (equivalentTo(eq, plan.startLine)) {
          if (sidesMatch(eq, plan.correctedLine)) return det("correct", `Wrote ${eq.cleaned}`);
          const reached = reachedGuidedIndex(plan, eq, 0);
          if (reached !== null) return det("ahead", `Jumped ahead correctly to ${eq.cleaned}`, { reachedIndex: reached });
          if (!hasBrackets(eq)) return det("correct", `Valid rewrite ${eq.cleaned}`);
          return det("partial", "Same as the starting line", {
            feedback: "That's the line you started from — now expand the bracket.",
          });
        }
        if (plan.wrongLine && equivalentTo(eq, plan.wrongLine)) return det("misconception", `Repeated ${eq.cleaned}`);
        return det("incorrect", `${eq.cleaned} changes the solution`, { feedback: wrongLineFeedback(plan, plan.startLine, eq) });
      }
      if (plan.correctedExpression && expressionEquals(norm, plan.correctedExpression, x)) {
        return det("correct", `Expression equals ${plan.correctedExpression}`);
      }
      if (plan.wrongExpression && expressionEquals(norm, plan.wrongExpression, x)) {
        return det("misconception", `Restated ${plan.wrongExpression}`);
      }
      if (confused) return det("confused", "Student expressed confusion");
      return /\d/.test(norm) ? det("incorrect", "Not the corrected step") : det("unclear", "No maths found");
    }
    case "guided":
    case "solve": {
      const idx = s.guidedIndex;
      const G = plan.guided[idx];
      const fromLine = G?.from ?? plan.correctedLine ?? plan.startLine;
      const eqs = extractEquations(norm, x).reverse();
      for (const eq of eqs) {
        if (equivalentTo(eq, plan.startLine)) {
          if (isSolvedForm(eq)) return det("correct", `Final answer ${eq.cleaned}`, { reachedIndex: -1 });
          if (G && sidesMatch(eq, G.to)) {
            return s.checkpoint === "guided"
              ? det("correct", `Wrote ${eq.cleaned}`)
              : det("progress", `Valid step ${eq.cleaned}`, { reachedIndex: idx + 1 });
          }
          const reached = reachedGuidedIndex(plan, eq, idx);
          if (reached !== null) return det(s.checkpoint === "guided" ? "ahead" : "progress", `Reached ${eq.cleaned}`, { reachedIndex: reached });
          return det("progress", `Valid but different step ${eq.cleaned}`, { reachedIndex: idx });
        }
        return det("incorrect", `${eq.cleaned} changes the solution`, { feedback: wrongLineFeedback(plan, fromLine, eq) });
      }
      const nums = extractNumbers(norm);
      if (nums.length) {
        const last = nums[nums.length - 1];
        const finalStep = s.checkpoint === "solve" || !G || G.isFinal;
        if (finalStep && plan.finalValues.some((v) => approxEqual(v, last))) {
          return det("correct", `Final value ${last}`, { reachedIndex: -1 });
        }
        if (G && !G.isFinal && s.checkpoint === "guided") {
          const target = tryParseEquation(G.to, x);
          const targetConst = target ? coeff(target.rhs, 0) : NaN;
          if ((G.operand !== null && approxEqual(last, Math.abs(G.operand))) || approxEqual(last, targetConst)) {
            return det("correct", `Named ${last}`);
          }
        }
        if (G && G.isFinal && G.operand !== null && approxEqual(last, G.operand)) {
          return det("partial", `Named the divisor ${last}`, {
            feedback: `Yes — divide both sides by ${last}.`,
          });
        }
        return det("incorrect", `Answered ${last}`);
      }
      if (confused) return det("confused", "Student expressed confusion");
      return det("unclear", "No maths found");
    }
    case "explain": {
      if (confused) return det("confused", "Student expressed confusion");
      const strong = matchesAny(norm, plan.explain.strong);
      if (strong) return det("correct", `Explanation shows the concept /${strong}/`);
      const partial = matchesAny(norm, plan.explain.partial);
      if (partial) return det("partial", `Explanation is on topic but incomplete /${partial}/`);
      return det("unclear", "Explanation doesn't show the concept yet");
    }
    default:
      return det("unclear", "Lesson complete");
  }
}

/* ------------------------------------------------------------------------ */
/* Transitions                                                               */
/* ------------------------------------------------------------------------ */

function computeMastery(s: TutorSession) {
  const e = s.evidence;
  const strong = e.explanationQuality === "strong";
  if (strong && !e.solutionRevealed && (e.identifiedIndependently || e.transferConfirmed)) {
    s.mastery = "demonstrated";
    s.masteryNote =
      e.identifiedIndependently && s.counters.hints === 0 && s.counters.confusion === 0
        ? "Spotted the mistake independently, corrected it, finished the problem and explained the rule. Understanding demonstrated in this session."
        : "Needed a different explanation at first, then applied the rule to a new example, finished the problem and explained why. Understanding demonstrated in this session — worth revisiting with a fresh question in a few days.";
  } else if (strong || e.explanationQuality === "partial" || e.correctedStep || e.solutionRevealed) {
    s.mastery = "emerging";
    s.masteryNote = e.solutionRevealed
      ? "Saw the worked solution. That's a fine place to learn from, but the concept isn't secure yet — the practice question below is the real test."
      : "Reached the answer with support. The concept is emerging but not yet secure — the practice question below is the next step.";
  } else {
    s.mastery = "not_yet";
    s.masteryNote = "One session isn't enough to judge this concept — we'll come back to it.";
  }
}

function finish(s: TutorSession) {
  s.completed = true;
  s.checkpoint = "done";
  unlock(s, totalLines(s));
  computeMastery(s);
  setState(s, s.mastery === "demonstrated" ? "CONCEPT_MASTERED" : "GUIDED_PRACTICE");
  say(s, "One last thing: scroll to the reflection and explain, in your own words, what went wrong in the original attempt.", { tone: "note" });
}

function askExplain(s: TutorSession, heavy: boolean) {
  s.checkpoint = "explain";
  const plan = s.plan!;
  if (heavy) {
    say(s, plan.solve.successHeavy, { tone: "check" });
    say(s, plan.explain.questionHeavy);
  } else {
    say(s, plan.solve.successLight);
  }
}

function solveSuccess(s: TutorSession, assisted = false) {
  const guidedHints = Object.entries(s.hintLevels).some(([k]) => k.startsWith("guided"));
  s.evidence.solvedIndependently = !assisted && s.scaffold === "light" && !guidedHints;
  s.evidence.correctedStep = true;
  unlock(s, totalLines(s));
  setState(s, "WAITING_FOR_STUDENT");
  askExplain(s, s.scaffold === "heavy");
}

function goToGuided(s: TutorSession, index: number, lead: string) {
  const plan = s.plan!;
  if (index < 0 || index >= plan.guided.length) {
    solveSuccess(s);
    return;
  }
  s.guidedIndex = index;
  s.checkpoint = s.scaffold === "light" ? "solve" : "guided";
  unlock(s, 1 + index);
  if (s.scaffold === "light") say(s, lead || "Nice — keep going.", { tone: "praise" });
  else say(s, `${lead ? `${lead} ` : ""}${plan.guided[index].prompt}`);
}

function afterFixStep(s: TutorSession, lead: string) {
  const plan = s.plan!;
  s.evidence.correctedStep = true;
  unlock(s, 1);
  if (plan.guided.length === 0) {
    solveSuccess(s);
    return;
  }
  s.guidedIndex = 0;
  if (s.scaffold === "light") {
    s.checkpoint = "solve";
    say(s, plan.fixStep.successLight, { tone: "praise" });
  } else {
    s.checkpoint = "guided";
    say(s, `${lead} ${plan.guided[0].prompt}`);
  }
}

function returnToOriginal(s: TutorSession) {
  const plan = s.plan!;
  const back = s.returnTo;
  s.returnTo = null;
  s.activeStrategy = null;
  s.scaffold = "heavy";
  if (back === "guided" || back === "solve") {
    const G = plan.guided[s.guidedIndex];
    s.checkpoint = "guided";
    say(s, G ? `Back to the equation: ${G.from}. ${G.prompt}` : "Let's finish the problem.");
    return;
  }
  if (back === "explain") {
    s.checkpoint = "explain";
    say(s, plan.explain.questionHeavy);
    return;
  }
  s.checkpoint = "fix_step";
  say(s, plan.fixStep.promptHeavy);
}

function revealSolution(s: TutorSession, lead?: string) {
  const plan = s.plan!;
  s.evidence.solutionRevealed = true;
  s.conceptRevealed = true;
  s.scaffold = "heavy";
  unlock(s, totalLines(s));
  setState(s, "SOLUTION_REVEALED");
  say(s, `${lead ? `${lead} ` : ""}Here's the full solution, one step at a time:`, {
    tone: "reveal",
    visual: { kind: "steps", lines: plan.fullSolution, check: plan.checkText },
  });
  s.checkpoint = "explain";
  s.activeStrategy = null;
  say(s, plan.explain.questionHeavy);
}

function presentStrategy(s: TutorSession, S: StrategyContent, lead?: string) {
  if (s.checkpoint !== "strategy" && s.checkpoint !== "practice") s.returnTo = s.checkpoint;
  s.activeStrategy = S.strategy;
  s.strategyMisses = 0;
  if (!s.strategiesUsed.includes(S.strategy)) s.strategiesUsed.push(S.strategy);
  s.checkpoint = "strategy";
  setState(s, "CONCEPTUAL_CONFUSION");
  if (lead) say(s, lead, { tone: "note" });
  if (S.intro) say(s, S.intro, { tone: "explain", strategy: S.strategy });
  say(s, S.question, { strategy: S.strategy, visual: S.visual });
}

function enterConfusion(s: TutorSession) {
  const plan = s.plan!;
  s.counters.confusion++;
  s.scaffold = "heavy";
  const next = plan.strategies.find((x) => !s.strategiesUsed.includes(x.strategy));
  if (!next) {
    revealSolution(s, "Let's look at the whole thing worked out — sometimes seeing every step at once makes it click.");
    return;
  }
  const lead = s.counters.confusion > 1 ? "That's okay — let's try a completely different way of looking at it." : undefined;
  presentStrategy(s, next, lead);
}

function startPractice(s: TutorSession) {
  const plan = s.plan!;
  const item = plan.practice[s.practiceIndex];
  if (!item) {
    returnToOriginal(s);
    return;
  }
  s.checkpoint = "practice";
  s.practiceMisses = 0;
  setState(s, "GUIDED_PRACTICE");
  say(s, item.prompt, { strategy: "guided_practice" });
}

function giveHint(s: TutorSession, prefix?: string) {
  const plan = s.plan!;
  const key = hintKey(s);
  const level = Math.min(4, (s.hintLevels[key] ?? 0) + 1);
  s.hintLevels[key] = level;
  s.counters.hints++;
  const lead = prefix ? `${prefix} ` : "";
  const join = (t: string) => (prefix?.trim().endsWith("—") ? `${lead}${t.charAt(0).toLowerCase()}${t.slice(1)}` : `${lead}${t}`);

  if (s.checkpoint === "strategy") {
    const S = currentStrategy(s);
    if (!S) return;
    if (level === 1) {
      say(s, `${lead}${S.correction}`, { tone: "hint", hintLevel: 1, strategy: S.strategy });
      setState(s, "HINT_PROVIDED");
    } else {
      say(s, `${lead}Here's how it works: ${S.success.replace(/^(Exactly!|Yes!?|Correct!)\s*(—\s*)?/i, "")}`, { tone: "explain", hintLevel: 4 });
      s.conceptRevealed = true;
      setState(s, "HINT_PROVIDED");
      returnToOriginal(s);
    }
    return;
  }
  if (s.checkpoint === "practice") {
    const item = plan.practice[s.practiceIndex];
    say(s, `${lead}${item?.worked ?? ""}`, { tone: "explain", hintLevel: 4 });
    setState(s, "HINT_PROVIDED");
    s.practiceIndex++;
    if (plan.practice[s.practiceIndex]) startPractice(s);
    else returnToOriginal(s);
    return;
  }
  if (s.checkpoint === "explain") {
    say(s, `${lead}Here's the key idea: ${plan.explain.partialReply}`, { tone: "explain" });
    finish(s);
    return;
  }

  let ladder: string[] = [];
  if (s.checkpoint === "identify") ladder = plan.hints.identify;
  else if (s.checkpoint === "fix_step") ladder = plan.hints.fix_step;
  else if (s.checkpoint === "guided" || s.checkpoint === "solve") ladder = plan.guided[s.guidedIndex]?.hints ?? [];
  const text = ladder[level - 1] ?? ladder[ladder.length - 1];
  if (!text) {
    revealSolution(s);
    return;
  }
  say(s, join(text), { tone: level === 4 ? "explain" : "hint", hintLevel: level });
  setState(s, "HINT_PROVIDED");

  if (level < 4) return;
  // Level 4 = full explanation of this step; then move the student forward.
  if (s.checkpoint === "identify") {
    s.conceptRevealed = true;
    s.scaffold = "heavy";
    s.checkpoint = "fix_step";
    say(s, plan.fixStep.promptHeavy);
  } else if (s.checkpoint === "fix_step") {
    s.scaffold = "heavy";
    unlock(s, 1);
    if (plan.guided.length === 0) solveSuccess(s, true);
    else {
      s.checkpoint = "guided";
      s.guidedIndex = 0;
      say(s, plan.guided[0].prompt);
    }
  } else {
    const G = plan.guided[s.guidedIndex];
    s.scaffold = "heavy";
    if (!G || G.isFinal) solveSuccess(s, true);
    else goToGuided(s, s.guidedIndex + 1, "");
  }
}

/* ------------------------------------------------------------------------ */
/* Public API                                                                */
/* ------------------------------------------------------------------------ */

export function applyEvaluation(session: TutorSession, text: string, ev: Evaluation): TutorSession {
  const s: TutorSession = structuredClone(session);
  const plan = s.plan;
  studentSays(s, text, `${ev.kind} · ${ev.source}: ${ev.evidence}`);
  if (!plan || s.checkpoint === "done") {
    say(s, s.completed ? "We've finished this one — have a go at the reflection below." : "Let's fix the working first — use “Edit working” to re-type the unclear lines.", { tone: "note" });
    return s;
  }
  if (ev.kind === "hint_request") {
    giveHint(s);
    return s;
  }
  if (["incorrect", "misconception"].includes(ev.kind)) s.counters.incorrect++;

  switch (s.checkpoint) {
    case "identify": {
      if (ev.kind === "ahead") {
        s.conceptRevealed = true;
        s.evidence.identifiedIndependently = !s.hintLevels.identify && s.counters.confusion === 0;
        s.evidence.correctedStep = true;
        if (s.scaffold === "light") setState(s, "QUICK_UNDERSTANDING");
        if (ev.reachedIndex === -1 || ev.reachedIndex === undefined || plan.guided.length === 0) solveSuccess(s);
        else goToGuided(s, ev.reachedIndex, s.scaffold === "light" ? "Exactly — you've already fixed it. Now finish it yourself." : "Yes — that's the corrected step.");
      } else if (ev.kind === "correct") {
        s.conceptRevealed = true;
        s.evidence.identifiedIndependently = !s.hintLevels.identify && s.counters.confusion === 0;
        s.checkpoint = "fix_step";
        if (s.scaffold === "light") {
          setState(s, "QUICK_UNDERSTANDING");
          say(s, plan.identify.successQuick, { tone: "praise" });
        } else {
          setState(s, "WAITING_FOR_STUDENT");
          say(s, `${plan.identify.successAfterSupport} ${plan.fixStep.promptHeavy}`);
        }
      } else if (ev.kind === "confused") enterConfusion(s);
      else if (ev.kind === "misconception") giveHint(s, plan.identify.misconceptionFeedback);
      else if (ev.kind === "partial") giveHint(s, "You're on the right track.");
      else if (ev.kind === "incorrect") giveHint(s, "Let's look a little closer.");
      else giveHint(s, "I'm not sure I followed —");
      break;
    }
    case "strategy": {
      const S = currentStrategy(s);
      if (!S) break;
      if (ev.kind === "correct") {
        s.conceptRevealed = true;
        say(s, S.success, { tone: "praise", strategy: S.strategy });
        if (S.strategy === "simpler_example") {
          s.evidence.transferConfirmed = true;
          returnToOriginal(s);
        } else if (plan.practice.length && !s.evidence.transferConfirmed && s.practiceIndex < plan.practice.length) {
          startPractice(s);
        } else returnToOriginal(s);
      } else if (ev.kind === "confused") enterConfusion(s);
      else {
        s.strategyMisses++;
        if (s.strategyMisses === 1) {
          s.hintLevels[hintKey(s)] = 1;
          s.counters.hints++;
          const lead = ev.kind === "partial" ? "You're part of the way there. " : ev.kind === "misconception" ? "Not quite. " : "";
          say(s, `${lead}${S.correction}`, { tone: "hint", hintLevel: 1, strategy: S.strategy });
          setState(s, "HINT_PROVIDED");
        } else enterConfusion(s);
      }
      break;
    }
    case "practice": {
      const item = plan.practice[s.practiceIndex];
      if (ev.kind === "correct") {
        s.evidence.transferConfirmed = true;
        setState(s, "GUIDED_PRACTICE");
        say(s, "Correct! You're applying the same rule. Now let's return to your original question.", { tone: "praise" });
        returnToOriginal(s);
      } else if (ev.kind === "incorrect" && s.practiceMisses === 0) {
        s.practiceMisses++;
        say(s, "Not quite. Work out the bracket first, then multiply the result.", { tone: "hint", hintLevel: 1 });
        setState(s, "HINT_PROVIDED");
      } else {
        say(s, ev.kind === "misconception" || ev.kind === "incorrect" ? item.explainWrong : `No problem — here's how it works: ${item.worked}`, {
          tone: "explain",
        });
        s.practiceIndex++;
        if (plan.practice[s.practiceIndex]) startPractice(s);
        else returnToOriginal(s);
      }
      break;
    }
    case "fix_step": {
      if (ev.kind === "correct") {
        setState(s, "WAITING_FOR_STUDENT");
        afterFixStep(s, `Yes — so the equation is ${plan.correctedLine}.`);
      } else if (ev.kind === "ahead") {
        s.evidence.correctedStep = true;
        setState(s, "WAITING_FOR_STUDENT");
        if (ev.reachedIndex === -1 || ev.reachedIndex === undefined) solveSuccess(s);
        else goToGuided(s, ev.reachedIndex, "Yes — that's right, and you've gone a step further.");
      } else if (ev.kind === "confused") {
        if (plan.strategies.some((x) => !s.strategiesUsed.includes(x.strategy))) enterConfusion(s);
        else giveHint(s, "No problem — let's make it smaller.");
      } else if (ev.kind === "misconception") giveHint(s, plan.fixStep.misconceptionFeedback);
      else if (ev.kind === "partial") giveHint(s, ev.feedback ?? "Nearly.");
      else if (ev.kind === "incorrect") giveHint(s, ev.feedback ? `Not quite — ${ev.feedback.charAt(0).toLowerCase()}${ev.feedback.slice(1)}` : "Not quite.");
      else giveHint(s, "I'm not sure I followed —");
      break;
    }
    case "guided": {
      const G = plan.guided[s.guidedIndex];
      if (ev.kind === "correct") {
        setState(s, "WAITING_FOR_STUDENT");
        if (!G || G.isFinal || ev.reachedIndex === -1) solveSuccess(s, !!s.hintLevels[hintKey(s)]);
        else goToGuided(s, s.guidedIndex + 1, G.confirm);
      } else if (ev.kind === "ahead") {
        setState(s, "WAITING_FOR_STUDENT");
        if (ev.reachedIndex === -1 || ev.reachedIndex === undefined) solveSuccess(s);
        else goToGuided(s, ev.reachedIndex, "Yes — and you've gone a step further.");
      } else if (ev.kind === "progress") giveHint(s, "That's a valid step, but not quite where we're heading.");
      else if (ev.kind === "partial") giveHint(s, ev.feedback ?? "Nearly.");
      else if (ev.kind === "confused") giveHint(s, "No problem — let's make it smaller.");
      else if (ev.kind === "incorrect" || ev.kind === "misconception") giveHint(s, ev.feedback ? `Not quite — ${ev.feedback}` : "Not quite.");
      else giveHint(s, "I'm not sure I followed —");
      break;
    }
    case "solve": {
      if (ev.kind === "correct" || (ev.kind === "ahead" && ev.reachedIndex === -1)) {
        solveSuccess(s);
      } else if (ev.kind === "progress") {
        if (ev.reachedIndex === -1 || (ev.reachedIndex ?? 0) >= plan.guided.length) solveSuccess(s);
        else {
          s.guidedIndex = Math.max(s.guidedIndex, ev.reachedIndex ?? s.guidedIndex);
          unlock(s, 1 + s.guidedIndex);
          say(s, "Good — that's a valid step. Keep going.", { tone: "praise" });
        }
      } else if (ev.kind === "confused") {
        s.scaffold = "heavy";
        s.checkpoint = "guided";
        const G = plan.guided[s.guidedIndex];
        say(s, `No problem — let's go one step at a time. ${G?.prompt ?? ""}`);
      } else {
        s.scaffold = "heavy";
        s.checkpoint = "guided";
        giveHint(s, ev.feedback ? `Not quite — ${ev.feedback} Let's go one step at a time.` : "Not quite — let's go one step at a time.");
      }
      break;
    }
    case "explain": {
      if (ev.kind === "correct") {
        s.evidence.explanationQuality = "strong";
        say(s, plan.explain.success, { tone: "praise" });
      } else if (ev.kind === "partial") {
        s.evidence.explanationQuality = "partial";
        say(s, `You're close. ${plan.explain.partialReply}`, { tone: "explain" });
      } else {
        say(s, `That's okay — here's one way to put it: ${plan.explain.partialReply}`, { tone: "explain" });
      }
      finish(s);
      break;
    }
  }
  return s;
}

export function reply(session: TutorSession, text: string): TutorSession {
  return applyEvaluation(session, text, evaluateReply(session, text));
}

export function requestHint(session: TutorSession): TutorSession {
  const s: TutorSession = structuredClone(session);
  if (!s.plan || s.completed || s.checkpoint === "done") return s;
  studentSays(s, "Can I have a hint?", "hint_request · deterministic: hint button");
  giveHint(s);
  return s;
}

export function switchStrategy(session: TutorSession, strategy: Strategy): TutorSession {
  const s: TutorSession = structuredClone(session);
  const plan = s.plan;
  if (!plan || s.completed || s.checkpoint === "done") return s;
  studentSays(s, `Can you explain it another way? (${STRATEGY_LABEL[strategy].toLowerCase()})`, "strategy_request · deterministic: explain-another-way");
  s.scaffold = "heavy";
  if (strategy === "guided_practice") {
    if (s.checkpoint !== "strategy" && s.checkpoint !== "practice") s.returnTo = s.checkpoint;
    if (s.practiceIndex >= plan.practice.length) s.practiceIndex = 0;
    startPractice(s);
    return s;
  }
  const S = plan.strategies.find((x) => x.strategy === strategy);
  if (!S) {
    say(s, `I don't have a ${STRATEGY_LABEL[strategy].toLowerCase()} for this one yet — here's a hint instead.`, { tone: "note" });
    giveHint(s);
    return s;
  }
  presentStrategy(s, S);
  return s;
}

export function revealFullSolution(session: TutorSession): TutorSession {
  const s: TutorSession = structuredClone(session);
  if (!s.plan || s.completed) return s;
  studentSays(s, "Please show me the full solution.", "reveal_request · deterministic: reveal button");
  revealSolution(s, "Of course.");
  return s;
}

/** Final-reflection evaluation: did the student name the original mistake? */
export function evaluateReflection(session: TutorSession, text: string): { quality: "strong" | "partial" | "weak"; feedback: string } {
  const plan = session.plan;
  const norm = normaliseReply(text);
  if (!plan || norm.length < 3) return { quality: "weak", feedback: "Try writing a sentence about what happened in your original step." };
  const strong = matchesAny(norm, plan.explain.strong);
  const namesMistake = /forg[oe]t|only|didn'?t|did not|missed|left|instead|wrong|should have|sign|calculat/.test(norm);
  if (strong && namesMistake) return { quality: "strong", feedback: "That's a precise, honest reflection — you named both what went wrong and the rule that fixes it." };
  if (strong || namesMistake) return { quality: "partial", feedback: `Good start. To make it complete, connect it to the rule: ${plan.reflection.takeaway}` };
  return { quality: "weak", feedback: `Here's one way to say it: ${plan.reflection.originalMistake} ${plan.reflection.takeaway}` };
}

/** Deterministic answer check for the final practice question. */
export function checkPracticeAnswer(answers: number[], variable: string, text: string): boolean {
  const norm = normaliseReply(text);
  const eqs = extractEquations(norm, variable);
  const values = eqs.length
    ? eqs.map((e) => solvedValue(e)).filter((v): v is number => v !== null)
    : extractNumbers(norm);
  if (!values.length) return false;
  return values.every((v) => answers.some((a) => approxEqual(a, v))) && (answers.length === 1 || values.length === answers.length);
}

export { parseEquation };
