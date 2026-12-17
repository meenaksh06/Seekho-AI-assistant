import {
  DEFAULT_TIMEOUT_MS,
  fetchWithTimeout,
  ProviderHTTPError,
  type AIProvider,
  type GenerateArgs,
} from "./provider";

export class OpenAICompatibleProvider implements AIProvider {
  readonly name = "openai-compatible";
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly baseUrl: string,
    private readonly defaultTimeout: number,
  ) {}

  async generateJSON({ system, prompt, image, timeoutMs }: GenerateArgs): Promise<string> {
    const content: Array<Record<string, unknown>> = [{ type: "text", text: prompt }];
    if (image) content.push({ type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.base64}` } });
    const res = await fetchWithTimeout(
      `${this.baseUrl.replace(/\/$/, "")}/chat/completions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content },
          ],
        }),
      },
      timeoutMs ?? this.defaultTimeout,
    );
    if (!res.ok) throw new ProviderHTTPError(res.status, `Provider returned HTTP ${res.status}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content ?? "";
  }
}

export class GeminiProvider implements AIProvider {
  readonly name = "gemini";
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly defaultTimeout: number,
  ) {}

  async generateJSON({ system, prompt, image, timeoutMs }: GenerateArgs): Promise<string> {
    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (image) parts.push({ inline_data: { mime_type: image.mimeType, data: image.base64 } });
    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
        }),
      },
      timeoutMs ?? this.defaultTimeout,
    );
    if (!res.ok) throw new ProviderHTTPError(res.status, `Provider returned HTTP ${res.status}`);
    const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  }
}

export interface ProviderStatus {
  mode: "live" | "demo";
  provider: string | null;
  model: string | null;
}

/** Choose a provider from environment variables. Returns null → deterministic demo mode. */
export function getProvider(env: NodeJS.ProcessEnv = process.env): AIProvider | null {
  const forced = env.AI_PROVIDER?.trim().toLowerCase();
  const timeout = Number(env.AI_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  if (forced === "demo") return null;
  const wantGemini = forced === "gemini" || (!forced && !!env.GEMINI_API_KEY);
  if (wantGemini && env.GEMINI_API_KEY) {
    return new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL || "gemini-2.5-flash", timeout);
  }
  if ((forced === "openai" || !forced) && env.OPENAI_API_KEY) {
    return new OpenAICompatibleProvider(
      env.OPENAI_API_KEY,
      env.OPENAI_MODEL || "gpt-4o",
      env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      timeout,
    );
  }
  return null;
}

export function providerStatus(env: NodeJS.ProcessEnv = process.env): ProviderStatus {
  const p = getProvider(env);
  return p ? { mode: "live", provider: p.name, model: p.model } : { mode: "demo", provider: null, model: null };
}
