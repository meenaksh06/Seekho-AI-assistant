export interface PipelineStage {
  id: string;
  label: string;
  status: "ok" | "skipped" | "fallback" | "error" | "warn";
  detail: string;
  ms?: number;
}
