import { describe, expect, it } from "vitest";
import { diagnose } from "@/lib/diagnosis/diagnose";
import { reply, requestHint, startSession } from "@/lib/tutor/engine";
import type { TutorSession } from "@/lib/tutor/types";

const d = diagnose({ question: "Solve 2(x + 3) = 14.", steps: ["2(x + 3) = 14", "2x + 3 = 14", "2x = 11", "x = 5.5"].map((text) => ({ text })) });
const tutorTexts = (s: TutorSession) => s.messages.filter((m) => m.role === "tutor").map((m) => m.text);
const play = (s: TutorSession, lines: string[]) => lines.reduce(reply, s);

describe("adaptive teaching engine", () => {
  it("Demo A — Aarav: quick understanding, short path", () => {
    let s = startSession(d, { openerStyle: "direct" });
    expect(tutorTexts(s)[0]).toBe("I noticed something in your first step. You multiplied x by 2, but what happened to the 3?");
    s = reply(s, "Oh, I forgot to multiply 3 by 2.");
    expect(s.state).toBe("QUICK_UNDERSTANDING");
    expect(tutorTexts(s).at(-1)).toBe("Exactly! That's the distributive property. Can you correct the first step?");
    s = reply(s, "2x + 6 = 14.");
    expect(tutorTexts(s).at(-1)).toBe("Perfect. Now finish it yourself.");
    s = reply(s, "x = 4.");
    expect(tutorTexts(s).at(-1)).toBe("Exactly right. Can you tell me why we multiplied both terms by 2?");
    s = reply(s, "Because the 2 multiplies everything inside the bracket.");
    expect(s.state).toBe("CONCEPT_MASTERED");
    expect(s.mastery).toBe("demonstrated");
    expect(s.strategiesUsed).toEqual([]);
  });

  it("Demo B — Riya: confusion triggers analogy, transfer check, step-by-step guidance", () => {
    let s = startSession(d, { openerStyle: "gentle" });
    expect(tutorTexts(s)[0]).toBe("I noticed that the 2 wasn't applied to the 3. What do you think should happen?");
    s = reply(s, "I don't understand why 3 should also be multiplied.");
    expect(s.state).toBe("CONCEPTUAL_CONFUSION");
    expect(tutorTexts(s).at(-1)).toMatch(/^Imagine you have two identical bags/);
    s = reply(s, "Two x and six chocolates?");
    expect(tutorTexts(s)).toContain("Exactly! So mathematically, that's 2x + 6.");
    expect(tutorTexts(s).at(-1)).toBe("Let's try a smaller question. What is 3(2 + 4)?");
    s = reply(s, "18?");
    expect(tutorTexts(s)).toContain("Correct! You're applying the same rule. Now let's return to your original question.");
    s = play(s, ["2x + 6", "6", "x = 4"]);
    expect(s.checkpoint).toBe("explain");
    s = reply(s, "Because there are two groups of (x + 3), so the 3 gets doubled too.");
    expect(s.state).toBe("CONCEPT_MASTERED");
    expect(s.evidence.transferConfirmed).toBe(true);
  });

  it("the two demos take genuinely different paths", () => {
    const a = play(startSession(d, { openerStyle: "direct" }), ["Oh, I forgot to multiply 3 by 2.", "2x + 6 = 14", "x = 4"]);
    const b = play(startSession(d, { openerStyle: "gentle" }), ["I don't understand why 3 should also be multiplied.", "Two x and six chocolates?", "18", "2x + 6", "6", "x = 4"]);
    expect(a.stateHistory).not.toEqual(b.stateHistory);
    expect(b.stateHistory).toContain("CONCEPTUAL_CONFUSION");
    expect(a.stateHistory).not.toContain("CONCEPTUAL_CONFUSION");
  });

  it("9. an incorrect response to a hint escalates the hint ladder", () => {
    let s = startSession(d);
    s = reply(s, "it stays 3");
    expect(s.state).toBe("HINT_PROVIDED");
    expect(s.hintLevels.identify).toBe(1);
    s = reply(s, "2x + 3 = 14");
    expect(s.hintLevels.identify).toBe(2);
  });

  it("10. repeated 'I don't understand' gets a different strategy each time, never a repeated question", () => {
    let s = startSession(d);
    for (let i = 0; i < 5; i++) s = reply(s, "I don't understand");
    expect(new Set(s.strategiesUsed).size).toBe(s.strategiesUsed.length);
    expect(s.strategiesUsed).toEqual(["analogy", "visual", "step_by_step", "simpler_example"]);
    expect(s.stateHistory).toContain("SOLUTION_REVEALED");
    const texts = tutorTexts(s);
    for (let i = 1; i < texts.length; i++) expect(texts[i]).not.toBe(texts[i - 1]);
    s = reply(s, "idk");
    expect(s.mastery).not.toBe("demonstrated"); // seeing the solution is not mastery
  });

  it("the hint ladder doesn't leak the final answer before level 4", () => {
    let s = startSession(d);
    const early: string[] = [];
    for (let i = 0; i < 3; i++) {
      s = requestHint(s);
      early.push(tutorTexts(s).at(-1)!);
    }
    for (const h of early) {
      expect(h).not.toMatch(/x\s*=\s*4\b/);
      expect(h).not.toMatch(/(?<![\d.])4(?![\d.])/);
    }
    for (const step of s.plan!.guided) for (const h of step.hints.slice(0, 2)) expect(h).not.toMatch(/x\s*=\s*4\b/);
  });

  it("one correct answer is not treated as mastery", () => {
    const s = play(startSession(d), ["Oh, I forgot to multiply 3 by 2.", "2x + 6 = 14", "x = 4"]);
    expect(s.state).not.toBe("CONCEPT_MASTERED");
    const weak = reply(s, "because");
    expect(weak.mastery).toBe("emerging");
  });

  it("maths in replies is checked symbolically, not by string match", () => {
    let s = play(startSession(d), ["Oh, I forgot to multiply 3 by 2."]);
    s = reply(s, "6 + 2x = 14"); // reordered but equivalent
    expect(s.evidence.correctedStep).toBe(true);
  });
});
