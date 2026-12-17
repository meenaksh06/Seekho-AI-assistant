import type { Diagnosis, MistakeDetail } from "../diagnosis/types";
import { parseEquation, solveEquation, tryParseEquation } from "../math/equation";
import { coeff, formatNumber } from "../math/polynomial";
import { describeTransition, guidedSteps, type GuidedStep } from "../math/solver";
import { escapeRegex } from "./text";
import type { LessonPlan, PracticeItem, StrategyContent } from "./types";

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];
const NUMBER_NAMES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** "2x + 3" -> regex tolerant of spacing: 2x\\s*\\+\\s*3 */
const flexPattern = (expr: string) => escapeRegex(expr.replace(/\s+/g, "")).split("").join("\\s*");

const lhs = (line: string) => line.split("=")[0].trim();
const rhs = (line: string) => line.split("=")[1]?.trim() ?? "";

function transformationOrdinal(d: Diagnosis, stepIndex: number): string {
  const given = d.steps.slice(0, stepIndex).filter((s) => s.status === "given").length;
  return ORDINALS[stepIndex - given] ?? `step ${stepIndex + 1}'s`;
}

/** A fresh, verified practice question of the same kind — never the same numbers. */
export function similarPractice(d: Diagnosis, m: MistakeDetail | null): LessonPlan["reflection"]["practiceQuestion"] {
  const x = d.variable;
  const candidates: string[] = [];
  if (m?.errorType === "distribution_error") candidates.push(`3(${x} - 2) = 12`, `4(${x} + 1) = 20`);
  else if (m?.errorType === "formula_misapplication") candidates.push(`(${x} + 2)^2 = 49`);
  else if (m?.errorType === "lost_solution") candidates.push(`${x}^2 = 25`);
  else if (m?.errorType === "sign_error") candidates.push(`5${x} - 7 = 13`, `3${x} + 4 = 19`);
  else if (m?.errorType === "inverse_operation_error") candidates.push(`4${x} = 28`, `6${x} = 42`);
  else candidates.push(`3(${x} + 2) = 21`, `5${x} - 3 = 17`);
  const original = d.equation?.replace(/\s+/g, "");
  const question = candidates.find((c) => c.replace(/\s+/g, "") !== original) ?? candidates[0];
  const sol = solveEquation(parseEquation(question));
  return { question: `Solve ${question}`, answers: sol.kind === "finite" ? sol.values : [], variable: x };
}

interface PlanContent {
  concept: string;
  openers: { direct: string; gentle: string };
  identifyExpect: LessonPlan["identify"]["expect"];
  identifyMisconception: string;
  successQuick: string;
  correctedExpression: string | null;
  wrongExpression: string | null;
  fixMisconception: string;
  hintsIdentify: string[];
  hintsFix: string[];
  strategies: StrategyContent[];
  practice: PracticeItem[];
  explainLight: string;
  explainHeavy: string;
  explainStrong: string[];
  explainPartial: string[];
  explainSuccess: string;
  explainPartialReply: string;
  takeaway: string;
}

function distributionContent(m: MistakeDetail, x: string): PlanContent {
  const k = m.info.multiplier ?? "2";
  const terms = m.info.terms ?? [x, "3"];
  const missed = m.info.missed?.[0] ?? terms[terms.length - 1];
  const first = terms[0];
  const kNum = Number(k);
  const missedNum = Number(missed);
  const product = Number.isFinite(kNum) && Number.isFinite(missedNum) ? formatNumber(kNum * missedNum) : `${k} × ${missed}`;
  const kFirst = Number.isFinite(kNum) && first === x ? `${k}${x}` : `${k} × ${first}`;
  const correctExpansion = m.info.correctExpansion ?? `${kFirst} + ${product}`;
  const original = m.info.original ?? `${k}(${terms.join(" + ")})`;
  const kWord = Number.isInteger(kNum) && kNum > 1 && kNum <= 10 ? NUMBER_NAMES[kNum] : null;
  const m_ = escapeRegex(missed);
  const k_ = escapeRegex(k);
  const p_ = escapeRegex(product);

  const conceptPatterns = [
    "\\b(forg[oe]t|missed|skipped|left (it |that )?out|didn'?t multiply|did not multiply|never multiplied|only multiplied)\\b",
    `(multipl|\\*|doubl|by ${k_}).{0,30}(?<![\\d.])${m_}(?![\\d.])`,
    `(?<![\\d.])${m_}(?![\\d.]).{0,30}(multipl|\\*|doubl|by ${k_}|too|also|as well)`,
    `(?<![\\d.])${p_}(?![\\d.])`,
    "\\b(both|each|every|all) (of )?(the )?(terms?|numbers?|parts?|things?)\\b",
    "everything inside|whole bracket|distribut",
  ];
  const explainStrong = [
    "\\b(both|each|every|all) (of )?(the )?(terms?|numbers?|parts?|things?)\\b",
    "everything (inside|in)|whole (bracket|thing)|distribut",
    "\\b(groups?|bags?|copies|lots) of\\b",
    `(?<![\\d.])${m_}(?![\\d.]).{0,40}(too|also|as well)`,
    "\\b(two|2) (groups|bags|lots|copies)\\b",
  ];
  const explainPartial = ["multipl|\\*|times|doubl", `(?<![\\d.])${m_}(?![\\d.])`, "bracket"];

  const strategies: StrategyContent[] = [
    kWord && first === x && missedNum > 0
      ? {
          strategy: "analogy",
          intro: "",
          question: `Imagine you have ${kWord} identical bags. Each bag contains ${x} chocolates and ${missed} extra chocolates. How many chocolates do you have altogether?`,
          visual: { kind: "bags", groups: kNum, perGroupVar: x, perGroupExtra: missed },
          expect: { type: "terms", terms: [kFirst, product], expression: correctExpansion, misconceptionExpression: m.info.studentExpansion },
          success: `Exactly! So mathematically, that's ${correctExpansion}.`,
          correction: `Count it bag by bag. Every bag has ${missed} extra chocolates — so with ${kWord} bags, how many extras is that?`,
        }
      : {
          strategy: "analogy",
          intro: "",
          question: `Imagine ${k} identical packets, each holding (${terms.join(" + ")}). If you tip all the packets out together, what do you have altogether?`,
          expect: { type: "terms", terms: [kFirst, product], expression: correctExpansion, misconceptionExpression: m.info.studentExpansion },
          success: `Exactly! So mathematically, that's ${correctExpansion}.`,
          correction: `Each packet contributes a ${missed} as well — so how many lots of ${missed} are there?`,
        },
    {
      strategy: "visual",
      intro: "Here's a picture of what the bracket means.",
      question: `This rectangle is ${k} tall and (${terms.join(" + ")}) wide, split into ${terms.length} parts. What is the area of each part?`,
      visual: { kind: "area", height: k, widths: terms, products: [kFirst, product] },
      expect: { type: "terms", terms: [kFirst, product], expression: correctExpansion, misconceptionExpression: m.info.studentExpansion },
      success: `Yes — the parts are ${kFirst} and ${product}, so ${original} = ${correctExpansion}. The ${k} reaches every part.`,
      correction: `Area = height × width. The right-hand part is ${k} tall and ${missed} wide — what's its area?`,
    },
    {
      strategy: "step_by_step",
      intro: "Let's slow right down and take one tiny piece at a time.",
      question: `${original} means ${k} × ${first} plus ${k} × ${missed}. We already know ${k} × ${first} = ${kFirst}. What is ${k} × ${missed}?`,
      expect: { type: "number", value: kNum * missedNum, misconception: missedNum },
      success: `Yes! So ${original} = ${kFirst} + ${product}. Both terms get multiplied.`,
      correction: `${k} × ${missed} means ${k} lots of ${missed}. Try adding ${missed} to itself ${kWord ? `${kWord} times` : `${k} times`}.`,
    },
    {
      strategy: "simpler_example",
      intro: `Let's take the ${x} out for a moment and use only numbers.`,
      question: "What is 3(2 + 4)? Work out the bracket first.",
      expect: { type: "number", value: 18, misconception: 10 },
      success: "Correct! 3(2 + 4) = 3 × 6 = 18 — the same as 3 × 2 + 3 × 4 = 6 + 12. The 3 multiplies both numbers.",
      correction: "Inside the bracket first: 2 + 4 = 6. Then three lots of 6 is…?",
    },
  ].filter((s) => Number.isFinite(kNum) && Number.isFinite(missedNum) ? true : s.strategy !== "step_by_step") as StrategyContent[];

  const practice: PracticeItem[] = [
    {
      prompt: "Let's try a smaller question. What is 3(2 + 4)?",
      answer: 18,
      misconception: 10,
      explainWrong: "Careful — 10 is 3 × 2 + 4, which multiplies only the 2. The 3 multiplies the whole bracket: 3 × (2 + 4) = 3 × 6 = 18.",
      worked: "3(2 + 4) means 3 lots of (2 + 4). Inside first: 2 + 4 = 6, and 3 × 6 = 18 — the same as 3 × 2 + 3 × 4 = 6 + 12.",
    },
    {
      prompt: "Try this one: what is 5(1 + 2)?",
      answer: 15,
      misconception: 7,
      explainWrong: "Close — 7 is 5 × 1 + 2. Both numbers need the 5: 5 × 1 + 5 × 2 = 5 + 10 = 15.",
      worked: "5(1 + 2) = 5 × 3 = 15, the same as 5 × 1 + 5 × 2 = 5 + 10.",
    },
    {
      prompt: "One more: what is 4(3 + 5)?",
      answer: 32,
      misconception: 17,
      explainWrong: "17 is 4 × 3 + 5 — the 5 missed out again. 4 × 3 + 4 × 5 = 12 + 20 = 32.",
      worked: "4(3 + 5) = 4 × 8 = 32, the same as 4 × 3 + 4 × 5 = 12 + 20.",
    },
  ];

  return {
    concept: "the distributive property",
    openers: {
      direct: `I noticed something in your ${"{ordinal}"} step. You multiplied ${first} by ${k}, but what happened to the ${missed}?`,
      gentle: `I noticed that the ${k} wasn't applied to the ${missed}. What do you think should happen?`,
    },
    identifyExpect: {
      type: "concept" as const,
      patterns: conceptPatterns,
      misconceptionPatterns: [
        "\\b(stays?|stayed|remains?|unchanged|nothing)\\b",
        ...(m.info.studentExpansion ? [flexPattern(m.info.studentExpansion)] : []),
      ],
    },
    identifyMisconception: `Not quite — leaving the ${missed} as it is is exactly what happened in your step.`,
    successQuick: `Exactly! That's the distributive property. Can you correct the ${"{ordinal}"} step?`,
    correctedExpression: correctExpansion,
    wrongExpression: m.info.studentExpansion ?? null,
    fixMisconception: `That's the same as your original step — the ${missed} still hasn't been multiplied by ${k}.`,
    hintsIdentify: [
      `Look closely at the ${missed} in your step. Did anything happen to it?`,
      `The ${k} outside the bracket multiplies every term inside the bracket, not just the first one.`,
      `Multiply each term inside: ${k} × ${first} = ${kFirst}, and ${k} × ${missed} = ?`,
      `${original} = ${k} × ${first} + ${k} × ${missed} = ${correctExpansion}. In your step, the ${missed} was never multiplied by ${k}.`,
    ],
    hintsFix: [
      `Start from ${m.fromLine} and expand just the left side.`,
      `Each term inside the bracket gets multiplied by ${k}; the right side stays as it is.`,
      `The left side becomes ${kFirst} + ___ ; fill in ${k} × ${missed}.`,
      `The corrected step is ${m.expectedLine}.`,
    ],
    strategies,
    practice,
    explainLight: `Exactly right. Can you tell me why we multiplied both terms by ${k}?`,
    explainHeavy: `In your own words, why did the ${missed} also need to be multiplied by ${k}?`,
    explainStrong,
    explainPartial,
    explainSuccess: `That's the heart of it. ${original} means ${k} lots of the whole bracket, so every term inside gets multiplied.`,
    explainPartialReply: `The ${k} outside multiplies everything inside the bracket — ${k} × ${first} and ${k} × ${missed}.`,
    takeaway: "A number outside a bracket multiplies every term inside it. Before moving on, check each term got multiplied.",
  };
}

function genericContent(m: MistakeDetail, x: string): PlanContent {
  const from = m.fromLine;
  const expected = m.expectedLine ?? "";
  let transition: GuidedStep | null = null;
  try {
    transition = expected ? describeTransition(from, expected, false) : null;
  } catch {
    transition = null;
  }
  const exp = tryParseEquation(expected, x);
  const expectedConst = exp ? coeff(exp.rhs, 0) : NaN;
  const operand = transition?.operand ?? null;
  const fromEq = tryParseEquation(from, x);
  const c = fromEq ? coeff(fromEq.rhs, 0) : NaN;
  const a = fromEq ? coeff(fromEq.lhs, 1) : NaN;

  const balance: StrategyContent | null =
    operand !== null && fromEq
      ? {
          strategy: "analogy",
          intro: "Think of the equation as a balance scale — both pans must always weigh the same.",
          question: `The left pan holds ${lhs(from)} and the right pan holds ${rhs(from)}. If you ${transition!.op === "add" ? "add" : "take"} ${formatNumber(operand)} ${transition!.op === "add" ? "to" : "off"} the left pan, what must you do to the right pan?`,
          visual: { kind: "balance", left: lhs(from), right: rhs(from), action: `${transition!.op === "add" ? "+" : "−"} ${formatNumber(operand)}` },
          expect: {
            type: "concept",
            patterns: [
              transition!.op === "add" ? "\\b(add|put|plus|\\+)" : "\\b(take|subtract|remove|minus|less|-)",
              "\\bsame\\b",
              `(?<![\\d.])${escapeRegex(formatNumber(expectedConst))}(?![\\d.])`,
            ],
            misconceptionPatterns: [transition!.op === "add" ? "\\b(take|subtract|remove)" : "\\b(add|put on|plus)"],
          },
          success: `Exactly — whatever happens to one pan happens to the other. So ${from} becomes ${expected}.`,
          correction: `If the pans have to stay level, the right pan must lose exactly what the left pan lost.`,
        }
      : null;

  const recompute: StrategyContent | null =
    operand !== null && Number.isFinite(c) && transition && (transition.op === "subtract" || transition.op === "add")
      ? {
          strategy: "step_by_step",
          intro: "Let's redo just the calculation, slowly.",
          question: `What is ${formatNumber(c)} ${transition.op === "add" ? "+" : "−"} ${formatNumber(operand)}?`,
          expect: { type: "number", value: transition.op === "add" ? c + operand : c - operand },
          success: `Yes — so the next line is ${expected}.`,
          correction: `Count ${transition.op === "add" ? "up" : "down"} ${formatNumber(operand)} from ${formatNumber(c)} on a number line.`,
        }
      : null;

  const base: PlanContent = {
    openers: { direct: "", gentle: "" },
    identifyExpect: { type: "any" },
    identifyMisconception: "Not quite.",
    successQuick: `Yes, that's it. Can you write the correct ${"{ordinal}"} step?`,
    correctedExpression: null,
    wrongExpression: null,
    fixMisconception: "That's the same as your original step — let's look again.",
    hintsIdentify: [
      `Compare ${from} with ${m.toLine}. What changed?`,
      m.whatShouldHaveHappened.split(". ")[0] + ".",
      transition ? transition.hints[2] : "Work out the next line carefully, keeping both sides balanced.",
      `${m.whatShouldHaveHappened}`,
    ],
    hintsFix: transition
      ? transition.hints
      : ["Keep both sides balanced.", "Do the same operation to both sides.", "Work one side at a time.", `The correct step is ${expected}.`],
    strategies: [],
    practice: [],
    explainLight: "Exactly right. What would you check next time to avoid that slip?",
    explainHeavy: "In your own words, what was the rule you needed in that step?",
    explainStrong: ["balance|both sides|same (thing|operation)|opposite|inverse|undo|check|substitut"],
    explainPartial: ["sign|minus|plus|divid|multipl|subtract|add"],
    explainSuccess: "That's exactly the habit that prevents this mistake.",
    explainPartialReply: "Whatever you do to one side of an equation, you must do to the other.",
    takeaway: "Every step must keep both sides of the equation equal. Substituting your answer back is the fastest check.",
    concept: "keeping equations balanced",
  };

  switch (m.errorType) {
    case "sign_error":
      return {
        ...base,
        concept: m.info.transposed ? "transposition (moving terms across =)" : "keeping track of signs",
        openers: {
          direct: `Look at your ${"{ordinal}"} step. When ${m.info.flippedTerm} moved across the equals sign, what should happen to its sign?`,
          gentle: `Something happened to ${m.info.flippedTerm} in your ${"{ordinal}"} step. What do you think it should have become on the other side?`,
        },
        identifyExpect: {
          type: "concept",
          patterns: ["\\b(sign|negative|minus|opposite|subtract|change|flip|switch)", `-\\s*${escapeRegex(m.info.flippedTerm ?? "")}`, `(?<![\\d.])${escapeRegex(formatNumber(expectedConst))}(?![\\d.])`],
          misconceptionPatterns: ["\\b(stays?|same sign|nothing|positive)\\b"],
        },
        identifyMisconception: `Not quite — keeping the same sign is what happened in your step.`,
        successQuick: `Exactly! Moving a term across "=" flips its sign. Can you correct that step?`,
        strategies: [balance, recompute].filter(Boolean) as StrategyContent[],
        explainLight: "Exactly right. Why does a term change sign when it crosses the equals sign?",
        explainHeavy: "In your own words, why does the sign flip when a term moves to the other side?",
        explainStrong: ["opposite|inverse|undo|both sides|balance|same (thing|operation)"],
        explainSuccess: "Spot on — 'moving' a term is really doing the opposite operation to both sides.",
        takeaway: "When a term crosses the equals sign, you're doing the opposite operation to both sides — so its sign flips.",
      };
    case "arithmetic_error":
      return {
        ...base,
        concept: "careful calculation",
        openers: {
          direct: `Your method in the ${"{ordinal}"} step is right. Can you recheck the calculation that gives ${rhs(m.toLine)}?`,
          gentle: `You chose the right operation in your ${"{ordinal}"} step — nice. Let's double-check one number: does ${rhs(m.toLine)} look right to you?`,
        },
        identifyExpect: Number.isFinite(expectedConst)
          ? { type: "number", value: expectedConst }
          : { type: "any" },
        successQuick: `Yes! So the ${"{ordinal}"} step should read… can you write it out?`,
        strategies: [recompute, balance].filter(Boolean) as StrategyContent[],
        explainLight: "Exactly right. How could you have caught that slip yourself?",
        explainHeavy: "What's one way to check your answer is right?",
        explainStrong: ["check|substitut|put (it )?back|plug|redo|verify"],
        explainSuccess: "Yes — substituting back is a 10-second check that catches slips like this every time.",
        takeaway: "Your method was sound — the slip was in one calculation. Substituting your answer back catches this instantly.",
      };
    case "inverse_operation_error":
      return {
        ...base,
        concept: "inverse operations",
        openers: {
          direct: `In your ${"{ordinal}"} step, ${x} was being multiplied by ${formatNumber(a)}. What operation undoes "multiplied by ${formatNumber(a)}"?`,
          gentle: `Let's look at how you got ${x} on its own. In ${from}, what is happening to ${x}?`,
        },
        identifyExpect: {
          type: "concept",
          patterns: ["divid|÷|/|\\bhalv|\\bsplit|share", "multipl(y|ied)"],
          misconceptionPatterns: ["\\bsubtract|\\bminus|take away"],
        },
        identifyMisconception: `Subtracting would undo an addition — but here ${x} is being multiplied.`,
        successQuick: "Exactly — division undoes multiplication. Can you redo that step?",
        strategies: [
          {
            strategy: "analogy",
            intro: "",
            question: "A number was multiplied by 3 to give 12. How would you get back to the original number?",
            expect: { type: "concept", patterns: ["divid|÷|/|\\bshare|\\bsplit", "(?<![\\d.])4(?![\\d.])"], misconceptionPatterns: ["subtract|minus|take away|(?<![\\d.])9(?![\\d.])"] },
            success: "Exactly — you undo multiplying by 3 by dividing by 3. Same idea here.",
            correction: "If 3 lots of the number make 12, what is one lot?",
          },
          {
            strategy: "simpler_example",
            intro: "Let's use a tiny example.",
            question: "3 × ? = 12. What's the missing number?",
            expect: { type: "number", value: 4, misconception: 9 },
            success: "Yes, 4 — you found it by dividing 12 by 3. That's the inverse operation.",
            correction: "Count in threes: 3, 6, 9, 12 — how many threes is that?",
          },
        ],
        explainLight: "Exactly right. Why did we divide rather than subtract?",
        explainHeavy: "In your own words, how do you decide which operation undoes another?",
        explainStrong: ["opposite|inverse|undo|reverse", "divid.*multipl|multipl.*divid"],
        explainSuccess: "That's it — every operation has an exact opposite that undoes it.",
        takeaway: "Undo an operation with its exact opposite: × is undone by ÷, + is undone by −.",
      };
    case "formula_misapplication":
      return {
        ...base,
        concept: "expanding (a + b)²",
        openers: {
          direct: `Is ${m.info.original} the same as ${m.info.studentExpansion}? Try it with ${x} = 1.`,
          gentle: `Let's test your ${"{ordinal}"} step with a number. If ${x} = 1, what are ${m.info.original} and ${m.info.studentExpansion}?`,
        },
        identifyExpect: {
          type: "concept",
          patterns: ["\\b(no|not|different|isn'?t|aren'?t)\\b", "middle|2ab|cross|twice"],
          misconceptionPatterns: ["\\b(yes|same|equal)\\b"],
        },
        identifyMisconception: `Try it: with ${x} = 1 the two sides give different numbers.`,
        successQuick: `Exactly — squaring a bracket creates a middle term. Can you expand ${m.info.original} properly?`,
        strategies: [
          {
            strategy: "visual",
            intro: "Picture the square as a real square.",
            question: `A square with side (${(m.info.terms ?? []).join(" + ")}) splits into pieces. How many pieces are there?`,
            visual: { kind: "square", terms: [(m.info.terms ?? [x])[0], (m.info.terms ?? [x, "3"])[1]] as [string, string] },
            expect: { type: "number", value: 4, misconception: 2 },
            success: `Yes — four pieces: one big square, two rectangles and one small square. The two rectangles are the middle term.`,
            correction: "Count the coloured regions: big square, small square… and what else?",
          },
          {
            strategy: "simpler_example",
            intro: "Numbers first.",
            question: "What is (2 + 3)²?",
            expect: { type: "number", value: 25, misconception: 13 },
            success: "Yes, 25 — but 2² + 3² is only 13. The missing 12 is the middle term 2 × 2 × 3.",
            correction: "Add inside the bracket first: 2 + 3 = 5. Then 5² = ?",
          },
        ],
        explainLight: "Exactly right. Why isn't (a + b)² just a² + b²?",
        explainHeavy: "In your own words, where does the middle term come from?",
        explainStrong: ["middle|2ab|twice|cross|itself|\\(a ?\\+ ?b\\)\\s*\\(a ?\\+ ?b\\)|rectangle"],
        explainSuccess: "Exactly — (a + b)² = (a + b)(a + b), and the cross terms make 2ab.",
        takeaway: "(a + b)² = a² + 2ab + b². Squaring a bracket means multiplying it by itself — never square term by term.",
      };
    case "missing_step":
      return {
        ...base,
        concept: "finishing the solution",
        openers: {
          direct: `Everything you wrote is correct! You stopped at ${from}, though.`,
          gentle: `Every line you wrote checks out — nice work. You're one step away.`,
        },
        explainLight: "Exactly right. How do you know when an equation is fully solved?",
        explainHeavy: "How can you tell when you've finished solving an equation?",
        explainStrong: [`\\b${x}\\b.{0,30}(alone|own|by itself|isolated)|isolat|on its own|by itself`],
        explainSuccess: `Yes — you're done when ${x} is alone on one side.`,
        takeaway: `An equation is solved when the variable stands alone: ${x} = a number.`,
      };
    default:
      return {
        ...base,
        concept: "equivalent equations",
        openers: {
          direct: `Something changes between ${from} and ${m.toLine}. Can you tell me what you did in that step?`,
          gentle: `I'd like to understand your thinking. What did you do to get from ${from} to ${m.toLine}?`,
        },
        successQuick: `Thanks — let's check it together. Can you write the correct ${"{ordinal}"} step?`,
        strategies: [balance, recompute].filter(Boolean) as StrategyContent[],
      };
  }
}

export function buildLessonPlan(d: Diagnosis): LessonPlan | null {
  const m = d.mistake;
  if (!m || !d.correctPath) return null;
  const x = d.variable;
  const ordinal = transformationOrdinal(d, m.stepIndex);
  const content = m.errorType === "distribution_error" ? distributionContent(m, x) : genericContent(m, x);
  const fill = (s: string) => s.replace(/\{ordinal\}/g, ordinal);

  const startLine = m.errorType === "missing_step" ? m.toLine : m.fromLine;
  let guided: GuidedStep[] = [];
  try {
    guided = guidedSteps(startLine);
  } catch {
    guided = [];
  }
  // fix_step covers the first transition (start → corrected line); guided steps continue from there.
  const correctedLine = m.errorType === "missing_step" ? null : (m.expectedLine ?? guided[0]?.to ?? null);
  const afterFix = m.errorType === "missing_step" ? guided : guided.slice(1);

  const values = d.correctPath.values;
  const finalAnswerText = d.correctPath.answerText;
  const correctedExpression = content.correctedExpression ?? (correctedLine ? lhs(correctedLine) : null);

  const fixPromptHeavy =
    m.errorType === "distribution_error"
      ? `Your equation was ${m.fromLine}. Using the same rule, what should the left side become?`
      : `Let's redo it together. Starting from ${m.fromLine}, ${guided[0]?.prompt.charAt(0).toLowerCase()}${guided[0]?.prompt.slice(1) ?? "what comes next?"}`;

  const checkText = d.correctPath.check;
  const fullSolution = [d.correctPath.startLine, ...d.correctPath.lines];

  return {
    errorType: m.errorType,
    concept: content.concept,
    variable: x,
    ordinal,
    startLine,
    wrongLine: m.toLine,
    correctedLine,
    correctedExpression,
    wrongExpression: content.wrongExpression,
    finalValues: values,
    finalAnswerText,
    checkText,
    fullSolution,
    openers: { direct: fill(content.openers.direct), gentle: fill(content.openers.gentle) },
    skipIdentify: m.errorType === "missing_step",
    identify: {
      expect: content.identifyExpect,
      successQuick: fill(content.successQuick),
      successAfterSupport: "Yes — that's the idea.",
      misconceptionFeedback: content.identifyMisconception,
    },
    fixStep: {
      promptLight: fill(content.successQuick),
      promptHeavy: fixPromptHeavy,
      successLight: values.length ? "Perfect. Now finish it yourself." : "Perfect. Keep going.",
      misconceptionFeedback: content.fixMisconception,
    },
    guided: afterFix,
    strategies: content.strategies,
    practice: content.practice,
    hints: { identify: content.hintsIdentify.map(fill), fix_step: content.hintsFix.map(fill) },
    solve: {
      successLight: content.explainLight,
      successHeavy: `You got it: ${finalAnswerText}.${checkText ? ` Let's check: ${checkText}` : ""}`,
    },
    explain: {
      questionLight: content.explainLight,
      questionHeavy: content.explainHeavy,
      strong: content.explainStrong,
      partial: content.explainPartial,
      success: content.explainSuccess,
      partialReply: content.explainPartialReply,
    },
    reflection: {
      originalMistake: m.whatYouDid,
      correctConcept: m.whatShouldHaveHappened,
      takeaway: content.takeaway,
      practiceQuestion: similarPractice(d, m),
    },
  };
}

/** Minimal plan for a fully-correct attempt: just a reflection on method. */
export function buildCorrectPlan(d: Diagnosis): LessonPlan | null {
  if (!d.correctPath || !d.equation) return null;
  return {
    errorType: "none",
    concept: "solving linear equations",
    variable: d.variable,
    ordinal: "first",
    startLine: d.equation,
    wrongLine: "",
    correctedLine: null,
    correctedExpression: null,
    wrongExpression: null,
    finalValues: d.correctPath.values,
    finalAnswerText: d.correctPath.answerText,
    checkText: d.correctPath.check,
    fullSolution: [d.correctPath.startLine, ...d.correctPath.lines],
    openers: { direct: "", gentle: "" },
    skipIdentify: true,
    identify: { expect: { type: "any" }, successQuick: "", successAfterSupport: "", misconceptionFeedback: "" },
    fixStep: { promptLight: "", promptHeavy: "", successLight: "", misconceptionFeedback: "" },
    guided: [],
    strategies: [],
    practice: [],
    hints: { identify: [], fix_step: [] },
    solve: { successLight: "", successHeavy: "" },
    explain: {
      questionLight: "Every step checks out. Which step needed the most care, and why does it keep the equation balanced?",
      questionHeavy: "Every step checks out. Which step needed the most care, and why?",
      strong: ["balance|both sides|same (thing|operation)|opposite|inverse|undo|distribut|each term|every term"],
      partial: ["multipl|divid|subtract|add|bracket"],
      success: "That's a precise explanation — you clearly know why each step works, not just how.",
      partialReply: "Whatever you do to one side, you do to the other.",
    },
    reflection: {
      originalMistake: "No mistake — every transformation preserved the solution.",
      correctConcept: "Each step kept both sides of the equation equal.",
      takeaway: "Your working is verified correct. Keep showing every step — it's what made this checkable.",
      practiceQuestion: similarPractice(d, null),
    },
  };
}

