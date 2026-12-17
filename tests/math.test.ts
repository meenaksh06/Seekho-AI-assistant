import { describe, expect, it } from "vitest";
import { extractEquationFromQuestion, parseEquation, sameSolutionSet, solveEquation } from "@/lib/math/equation";
import { workedSolution } from "@/lib/math/solver";

describe("math core", () => {
  it("parses implicit multiplication, unicode and brackets", () => {
    const eq = parseEquation("2(x − 3) + 4x = 3×6");
    expect(solveEquation(eq)).toEqual({ kind: "finite", values: [4] });
  });

  it("treats equivalent equations as having the same solution set", () => {
    const a = solveEquation(parseEquation("2(x + 3) = 14"));
    const b = solveEquation(parseEquation("2x + 6 = 14"));
    const wrong = solveEquation(parseEquation("2x + 3 = 14"));
    expect(sameSolutionSet(a, b)).toBe(true);
    expect(sameSolutionSet(a, wrong)).toBe(false);
  });

  it("solves quadratics", () => {
    expect(solveEquation(parseEquation("(x + 3)^2 = 25"))).toEqual({ kind: "finite", values: [-8, 2] });
  });

  it("extracts the equation from question text and flags ambiguity", () => {
    expect(extractEquationFromQuestion("Solve 2(x + 3) = 14.")?.equation).toBe("2(x + 3) = 14");
    expect(extractEquationFromQuestion("Solve 2x = 8 and 3x = 9")?.ambiguous).toBe(true);
    expect(extractEquationFromQuestion("Find the area of the circle")).toBeNull();
  });

  it("generates a worked solution where every line is verified", () => {
    const ws = workedSolution(parseEquation("2(x + 3) = 14"));
    expect(ws.lines).toEqual(["2x + 6 = 14", "2x = 8", "x = 4"]);
    expect(ws.verified).toBe(true);
    expect(ws.values).toEqual([4]);
  });
});
