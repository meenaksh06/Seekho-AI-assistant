import { describe, expect, it } from "vitest";
import { gateExtraction } from "@/lib/ai/pipeline";
import { diagnose } from "@/lib/diagnosis/diagnose";

const run = (question: string, steps: string[]) => diagnose({ question, steps: steps.map((text) => ({ text })) });

describe("diagnosis — evaluation cases", () => {
  it("1. correct solution is not falsely flagged", () => {
    const d = run("Solve 2(x + 3) = 14.", ["2(x + 3) = 14", "2x + 6 = 14", "2x = 8", "x = 4"]);
    expect(d.verdict).toBe("correct");
    expect(d.mistake).toBeNull();
    expect(d.steps.every((s) => s.status === "given" || s.status === "correct")).toBe(true);
  });

  it("2. distribution error is localised to the earliest incorrect transformation", () => {
    const d = run("Solve 2(x + 3) = 14.", ["2(x + 3) = 14", "2x + 3 = 14", "2x = 11", "x = 5.5"]);
    expect(d.verdict).toBe("incorrect");
    expect(d.firstErrorIndex).toBe(1);
    expect(d.mistake?.errorType).toBe("distribution_error");
    expect(d.mistake?.expectedLine).toBe("2x + 6 = 14");
    // later steps are valid algebra but inherit the error
    expect(d.steps.map((s) => s.status)).toEqual(["given", "incorrect", "carried_forward", "carried_forward"]);
    expect(d.studentAnswer?.holds).toBe(false);
  });

  it("3. sign error (transposition)", () => {
    const d = run("Solve 3x + 5 = 20.", ["3x + 5 = 20", "3x = 20 + 5", "3x = 25", "x = 25/3"]);
    expect(d.mistake?.errorType).toBe("sign_error");
    expect(d.mistake?.category).toBe("transposition");
    expect(d.firstErrorIndex).toBe(1);
  });

  it("4. arithmetic error", () => {
    const d = run("Solve 4(x − 2) = 20.", ["4x − 8 = 20", "4x = 26", "x = 6.5"]);
    expect(d.mistake?.errorType).toBe("arithmetic_error");
    expect(d.firstErrorIndex).toBe(1);
  });

  it("5. missing step: valid but unfinished working", () => {
    const d = run("Solve 2(x + 5) = 18.", ["2x + 10 = 18", "2x = 8"]);
    expect(d.verdict).toBe("incomplete");
    expect(d.mistake?.errorType).toBe("missing_step");
    expect(d.steps[1].status).toBe("needs_attention");
  });

  it("6. incorrect formula: (a + b)² squared term by term", () => {
    const d = run("Solve (x + 3)² = 25.", ["(x + 3)² = 25", "x² + 9 = 25", "x² = 16", "x = 4"]);
    expect(d.mistake?.errorType).toBe("formula_misapplication");
    expect(d.firstErrorIndex).toBe(1);
  });

  it("wrong inverse operation", () => {
    const d = run("Solve 5x − 4 = 21.", ["5x − 4 = 21", "5x = 25", "x = 20"]);
    expect(d.mistake?.errorType).toBe("inverse_operation_error");
    expect(d.firstErrorIndex).toBe(2);
  });

  it("7. unreadable handwriting asks for a clearer image instead of guessing", () => {
    const g = gateExtraction({
      readable: true,
      question: "Solve 2(x + 3) = 14",
      subject: "Mathematics",
      topic: "",
      student_steps: [{ text: "2x + ? = 14", confidence: 0.2, illegible: true }],
      overall_confidence: 0.3,
      issues: [],
    });
    expect(g.status).toBe("unreadable");
    const partial = gateExtraction({
      readable: true,
      question: "Solve 2(x + 3) = 14",
      subject: "Mathematics",
      topic: "",
      student_steps: [
        { text: "2x + 3 = 14", confidence: 0.95, illegible: false },
        { text: "2x = 11", confidence: 0.55, illegible: false },
      ],
      overall_confidence: 0.8,
      issues: [],
    });
    expect(partial.status).toBe("needs_confirmation");
    expect(partial.uncertainLines).toEqual([1]);
  });

  it("unparseable lines are not checked and the verdict is honest", () => {
    const d = run("Solve 2(x + 3) = 14.", ["2(x + 3) = 14", "2x + 3 = ##", "x = 5.5"]);
    expect(d.steps[1].status).toBe("unverifiable");
  });

  it("8. ambiguous question is not diagnosed", () => {
    const d = run("Solve 2x = 8 and 3x = 9", ["5x = 1"]);
    expect(d.verdict).toBe("cannot_verify");
    expect(d.mistake).toBeNull();
    expect(d.issues[0]).toMatch(/more than one equation/);
  });

  it("an unclassifiable error is localised but not given an invented cause", () => {
    const d = run("Solve 2(x + 3) = 14.", ["2x + 6 = 14", "7x = 100"]);
    expect(d.firstErrorIndex).toBe(1);
    expect(d.mistake?.errorType).toBe("unclassified");
    expect(d.mistake!.confidence).toBeLessThan(0.5);
  });

  it("the final solution is mathematically verified by substitution", () => {
    const d = run("Solve 2(x + 3) = 14.", ["2x + 3 = 14"]);
    expect(d.correctPath?.verified).toBe(true);
    expect(d.correctPath?.check).toContain("2(4 + 3) = 14");
  });
});
