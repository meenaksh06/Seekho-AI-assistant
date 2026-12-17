import type { ExtractionOutcome } from "@/lib/ai/pipeline";
import type { AnalysisResult } from "@/lib/ai/schemas";
import type { Diagnosis } from "@/lib/diagnosis/types";
import type { PipelineStage } from "@/lib/pipeline-types";
import type { Strategy, TutorSession } from "@/lib/tutor/types";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
    public readonly payload?: unknown,
  ) {
    super(message);
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError("Couldn't reach the server. Check your connection and try again.", "network", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError((data as { message?: string }).message ?? `Request failed (${res.status})`, (data as { error?: string }).error ?? "error", res.status, data);
  }
  return data as T;
}

export const api = {
  health: async () => {
    const res = await fetch("/api/health");
    return (await res.json()) as { mode: "live" | "demo"; provider: string | null; model: string | null };
  },
  analyze: async (imageDataUrl: string) => {
    const data = await post<{ outcome: ExtractionOutcome; stage: PipelineStage } | { error: string; message: string }>("/api/analyze", { imageDataUrl });
    if ("error" in data) throw new ApiError(data.message, data.error, 200, data);
    return data;
  },
  diagnose: (body: { question: string; steps: Array<{ text: string; ocrConfidence?: number }>; source: "image" | "typed" | "sample"; topic?: string }) =>
    post<{ diagnosis: Diagnosis; result: AnalysisResult; stages: PipelineStage[] }>("/api/diagnose", body),
  start: (diagnosis: Diagnosis, profileId: string | null, openerStyle: "direct" | "gentle") =>
    post<{ session: TutorSession }>("/api/tutor", { action: "start", diagnosis, profileId, openerStyle }),
  reply: (session: TutorSession, message: string) => post<{ session: TutorSession }>("/api/tutor", { action: "reply", session, message }),
  hint: (session: TutorSession) => post<{ session: TutorSession }>("/api/tutor", { action: "hint", session }),
  strategy: (session: TutorSession, strategy: Strategy) => post<{ session: TutorSession }>("/api/tutor", { action: "strategy", session, strategy }),
  reveal: (session: TutorSession) => post<{ session: TutorSession }>("/api/tutor", { action: "reveal", session }),
};
