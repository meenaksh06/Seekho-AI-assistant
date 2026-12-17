import { describe, expect, it } from "vitest";
import { explanationSafetyIssues, extractFromImage } from "@/lib/ai/pipeline";
import { generateStructured, InvalidStructuredOutputError, ProviderTimeoutError, type AIProvider } from "@/lib/ai/provider";
import { getProvider } from "@/lib/ai/providers";
import { ExtractionSchema } from "@/lib/ai/schemas";
import { diagnose } from "@/lib/diagnosis/diagnose";

const img = { base64: "AAAA", mimeType: "image/png" };
const fake = (fn: () => Promise<string>): AIProvider => ({ name: "fake", model: "fake-1", generateJSON: fn });

describe("AI layer", () => {
  it("11. provider timeout is reported honestly, not as success", async () => {
    const out = await extractFromImage(fake(() => Promise.reject(new ProviderTimeoutError(10))), img);
    expect(out.status).toBe("error");
    if (out.status === "error") expect(out.code).toBe("timeout");
  });

  it("12. invalid structured output is retried, then rejected", async () => {
    let calls = 0;
    const p = fake(async () => {
      calls++;
      return '{"readable": "maybe"}';
    });
    await expect(generateStructured(p, ExtractionSchema, { system: "", prompt: "" })).rejects.toBeInstanceOf(InvalidStructuredOutputError);
    expect(calls).toBe(2);
    const out = await extractFromImage(p, img);
    expect(out.status === "error" && out.code).toBe("invalid_output");
  });

  it("recovers JSON wrapped in code fences", async () => {
    const json = { readable: true, question: "Solve 2x = 8", student_steps: [{ text: "x = 4", confidence: 0.9 }], overall_confidence: 0.9 };
    const out = await extractFromImage(fake(async () => "```json\n" + JSON.stringify(json) + "\n```"), img);
    expect(out.status).toBe("ok");
  });

  it("rejects model explanations that leak the answer or shame the student", () => {
    const d = diagnose({ question: "Solve 2(x + 3) = 14", steps: [{ text: "2x + 3 = 14" }] });
    expect(
      explanationSafetyIssues({ what_you_did: "You wrote 2x + 3 = 14, a careless slip.", what_should_have_happened: "So x = 4.", why_it_matters: "It changes things." }, d),
    ).toEqual(expect.arrayContaining(["contains blaming or shaming language", "reveals the final answer too early"]));
    expect(
      explanationSafetyIssues(
        { what_you_did: "You multiplied x by 2 but left the 3, giving 2x + 3.", what_should_have_happened: "Both terms get multiplied: 2x + 6.", why_it_matters: "The equation changed." },
        d,
      ),
    ).toEqual([]);
  });

  it("falls back to demo mode without keys and never exposes them", () => {
    expect(getProvider({} as NodeJS.ProcessEnv)).toBeNull();
    expect(getProvider({ GEMINI_API_KEY: "k" } as unknown as NodeJS.ProcessEnv)?.name).toBe("gemini");
    expect(getProvider({ OPENAI_API_KEY: "k", AI_PROVIDER: "demo" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});
