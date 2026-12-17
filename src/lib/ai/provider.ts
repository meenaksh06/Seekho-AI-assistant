import type { ZodType, ZodTypeDef } from "zod";

export interface VisionInput {
  base64: string;
  mimeType: string;
}

export interface GenerateArgs {
  system: string;
  prompt: string;
  image?: VisionInput;
  timeoutMs?: number;
}

/** Any model that can return JSON text. Swap providers without touching the app. */
export interface AIProvider {
  readonly name: string;
  readonly model: string;
  generateJSON(args: GenerateArgs): Promise<string>;
}

export class ProviderTimeoutError extends Error {
  constructor(ms: number) {
    super(`The AI provider did not respond within ${ms} ms`);
    this.name = "ProviderTimeoutError";
  }
}
export class ProviderHTTPError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ProviderHTTPError";
  }
}
export class InvalidStructuredOutputError extends Error {
  constructor(
    message: string,
    public readonly raw?: string,
  ) {
    super(message);
    this.name = "InvalidStructuredOutputError";
  }
}

export const DEFAULT_TIMEOUT_MS = 30_000;

export async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw new ProviderTimeoutError(timeoutMs);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Models sometimes wrap JSON in ``` fences or add prose; recover the object if possible. */
export function extractJSON(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new InvalidStructuredOutputError("Model output was not valid JSON", raw);
  }
}

/**
 * Ask for JSON, validate with Zod, retry once with the validation errors.
 * Never returns unvalidated data — callers get a typed object or an error.
 */
export async function generateStructured<T>(
  provider: AIProvider,
  schema: ZodType<T, ZodTypeDef, unknown>,
  args: GenerateArgs,
  retries = 1,
): Promise<T> {
  let prompt = args.prompt;
  let lastError = "";
  for (let attempt = 0; attempt <= retries; attempt++) {
    const raw = await provider.generateJSON({ ...args, prompt });
    let parsed: unknown;
    try {
      parsed = extractJSON(raw);
    } catch (e) {
      lastError = (e as Error).message;
      prompt = `${args.prompt}\n\nYour previous reply was not valid JSON. Reply with ONLY a JSON object.`;
      continue;
    }
    const result = schema.safeParse(parsed);
    if (result.success) return result.data;
    lastError = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    prompt = `${args.prompt}\n\nYour previous JSON failed validation (${lastError}). Reply with ONLY a corrected JSON object.`;
  }
  throw new InvalidStructuredOutputError(`Model output failed validation: ${lastError}`);
}
