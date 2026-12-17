import type { ErrorType, MistakeInfo } from "./types";

export interface MistakeExplanation {
  headline: string;
  whatYouDid: string;
  whatShouldHaveHappened: string;
  whyItMatters: string;
}

const lhsOf = (line: string) => line.split("=")[0]?.trim() ?? line;

/**
 * Deterministic, verifier-grounded explanations. These are always available
 * (demo mode, model outage) and act as the fallback when a model explanation
 * fails safety checks.
 */
export function explainMistake(
  errorType: ErrorType,
  info: MistakeInfo,
  fromLine: string,
  toLine: string,
  expectedLine: string | null,
  variable: string,
): MistakeExplanation {
  const expected = expectedLine ?? "a line with the same solution";
  switch (errorType) {
    case "distribution_error": {
      const k = info.multiplier ?? "the number outside";
      const terms = info.terms ?? [];
      const missed = (info.missed ?? []).join(" and ");
      const first = terms[0] ?? variable;
      if (info.operation?.startsWith("dividing")) {
        return {
          headline: `Only part of the bracket was divided`,
          whatYouDid: `You divided ${first} but left ${missed} as it was, so ${info.original} became ${info.studentExpansion}.`,
          whatShouldHaveHappened: `Division applies to the whole numerator — every term gets divided. ${info.original} = ${info.correctExpansion}.`,
          whyItMatters: `Dividing only one term changes the value of the expression, so the equation you go on to solve is a different one.`,
        };
      }
      return {
        headline: `The ${k} wasn't applied to the ${missed}`,
        whatYouDid: `You multiplied ${first} by ${k}, but the ${missed} inside the bracket stayed as ${missed}. So ${info.original} became ${info.studentExpansion}.`,
        whatShouldHaveHappened: `The ${k} multiplies every term inside the bracket: ${terms.map((t) => `${k} × ${t}`).join(" and ")}. So ${info.original} = ${info.correctExpansion}.`,
        whyItMatters: `${info.original} means ${k} complete groups of (${terms.join(" + ")}). Leaving the ${missed} un-multiplied quietly changes the equation — so every step after this, even if done perfectly, solves a different problem.`,
      };
    }
    case "sign_error": {
      const t = info.flippedTerm ?? "a term";
      if (info.transposed) {
        return {
          headline: `${t} crossed the "=" without changing sign`,
          whatYouDid: `When ${t} moved from one side of the equals sign to the other, its sign stayed the same.`,
          whatShouldHaveHappened: `Moving a term across "=" really means doing the opposite operation to both sides, so its sign flips. The next line should be ${expected}.`,
          whyItMatters: `An equation is a balance. Adding to one side while the other side "subtracts" breaks the balance, which changes the answer.`,
        };
      }
      return {
        headline: `A sign changed between these lines`,
        whatYouDid: `Going from ${fromLine} to ${toLine}, the sign of ${t} flipped.`,
        whatShouldHaveHappened: `Each term should keep its sign unless you deliberately do the same operation to both sides. The next line should be ${expected}.`,
        whyItMatters: `A single flipped sign gives a completely different solution, even when every other step is right.`,
      };
    }
    case "arithmetic_error":
      return {
        headline: `The method is right — a calculation slipped`,
        whatYouDid: `You chose the right operation going from ${fromLine} to ${toLine}, but one of the numbers was worked out incorrectly.`,
        whatShouldHaveHappened: `Redo the calculation carefully: the next line should be ${expected}.`,
        whyItMatters: `One small slip carries through to the final answer. Checking each calculation (or substituting your answer back) catches it.`,
      };
    case "inverse_operation_error":
      return {
        headline: `The wrong operation was used to undo`,
        whatYouDid: `To get ${variable} on its own you ${info.operation ?? "used the wrong inverse operation"}.`,
        whatShouldHaveHappened: `Undo an operation with its exact opposite: multiplication is undone by division, addition by subtraction. The next line should be ${expected}.`,
        whyItMatters: `"Undoing" with the wrong operation doesn't keep both sides equal, so the value you get doesn't satisfy the equation.`,
      };
    case "formula_misapplication":
      return {
        headline: `${info.original ?? "The square"} isn't just the squares of its terms`,
        whatYouDid: `You squared each term separately, so ${info.original} became ${info.studentExpansion}.`,
        whatShouldHaveHappened: `(a + b)² = a² + 2ab + b². So ${info.original} = ${info.correctExpansion}.`,
        whyItMatters: `Squaring a bracket means multiplying it by itself — (${(info.terms ?? []).join(" + ")})(${(info.terms ?? []).join(" + ")}) — which creates a middle term you can't skip.`,
      };
    case "lost_solution":
      return {
        headline: `One of the solutions went missing`,
        whatYouDid: `Going from ${fromLine} to ${toLine}, some valid answers were dropped.`,
        whatShouldHaveHappened: `When you take a square root, remember both the positive and the negative root (±).`,
        whyItMatters: `An equation like ${variable}² = 9 is true for two values. Reporting only one gives an incomplete answer.`,
      };
    case "copy_error":
      return {
        headline: `The first line doesn't match the question`,
        whatYouDid: `Your first line, ${toLine}, isn't the same equation as the question (${fromLine}).`,
        whatShouldHaveHappened: `Start by copying the question exactly: ${fromLine}.`,
        whyItMatters: `If the starting equation changes, even perfect working solves a different problem.`,
      };
    case "missing_step":
      return {
        headline: `Correct so far — but unfinished`,
        whatYouDid: `Every step you wrote is valid, but the working stops at ${toLine} before ${variable} is found.`,
        whatShouldHaveHappened: `Keep going until ${variable} is on its own on one side.`,
        whyItMatters: `The question asks for the value of ${variable}; the last step is where the answer appears.`,
      };
    case "unclassified":
      return {
        headline: `This step changes the answer`,
        whatYouDid: `Going from ${lhsOf(fromLine)} … to ${toLine} changes the solution of the equation, but I can't confidently tell which rule slipped.`,
        whatShouldHaveHappened: `A correct next line would be ${expected}.`,
        whyItMatters: `I'd rather ask than guess. Tell me what you did in this step and we'll find it together.`,
      };
    default:
      return {
        headline: "Every step checks out",
        whatYouDid: "Each line has the same solution as the one before it.",
        whatShouldHaveHappened: "Nothing to fix.",
        whyItMatters: "Your reasoning holds together from start to finish.",
      };
  }
}
