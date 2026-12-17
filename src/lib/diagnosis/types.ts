export type ErrorType =
  | "none"
  | "distribution_error"
  | "sign_error"
  | "arithmetic_error"
  | "inverse_operation_error"
  | "formula_misapplication"
  | "lost_solution"
  | "copy_error"
  | "missing_step"
  | "unclassified";

export type MisconceptionCategory =
  | "distribution"
  | "sign"
  | "arithmetic"
  | "formula"
  | "transposition"
  | "conceptual";

export const CATEGORY_LABEL: Record<MisconceptionCategory, string> = {
  distribution: "Distribution errors",
  sign: "Sign errors",
  arithmetic: "Arithmetic errors",
  formula: "Formula confusion",
  transposition: "Incorrect transposition",
  conceptual: "Conceptual gaps",
};

export const ERROR_LABEL: Record<ErrorType, string> = {
  none: "No error",
  distribution_error: "Distributive property",
  sign_error: "Sign error",
  arithmetic_error: "Arithmetic slip",
  inverse_operation_error: "Wrong inverse operation",
  formula_misapplication: "Formula misapplied",
  lost_solution: "Lost a solution",
  copy_error: "Question copied incorrectly",
  missing_step: "Unfinished working",
  unclassified: "Changes the answer (cause unclear)",
};

export type StepStatus =
  | "given"
  | "correct"
  | "needs_attention"
  | "incorrect"
  | "carried_forward"
  | "unverifiable";

export interface MistakeInfo {
  multiplier?: string;
  terms?: string[];
  missed?: string[];
  original?: string;
  correctExpansion?: string;
  studentExpansion?: string;
  flippedTerm?: string;
  transposed?: boolean;
  operation?: string;
  expectedValue?: string;
  studentValue?: string;
}

export interface TraceStep {
  index: number;
  text: string;
  latex: string;
  status: StepStatus;
  note: string;
  ocrConfidence?: number;
}

export interface MistakeDetail {
  stepIndex: number;
  fromLine: string;
  toLine: string;
  expectedLine: string | null;
  errorType: ErrorType;
  category: MisconceptionCategory | null;
  /** Confidence in the *cause*; localisation confidence is tracked separately. */
  confidence: number;
  headline: string;
  whatYouDid: string;
  whatShouldHaveHappened: string;
  whyItMatters: string;
  info: MistakeInfo;
  explanationSource: "template" | "model";
}

export type Verdict = "correct" | "incorrect" | "incomplete" | "cannot_verify";

export interface Diagnosis {
  question: string;
  equation: string | null;
  variable: string;
  verdict: Verdict;
  steps: TraceStep[];
  firstErrorIndex: number | null;
  mistake: MistakeDetail | null;
  correctPath: {
    startLine: string;
    lines: string[];
    answerText: string;
    values: number[];
    verified: boolean;
    check: string | null;
  } | null;
  studentAnswer: { text: string; value: number | null; check: string | null; holds: boolean | null } | null;
  issues: string[];
  localizationConfidence: number;
}

export function categoryFor(errorType: ErrorType, info: MistakeInfo): MisconceptionCategory | null {
  switch (errorType) {
    case "distribution_error":
      return "distribution";
    case "sign_error":
      return info.transposed ? "transposition" : "sign";
    case "arithmetic_error":
      return "arithmetic";
    case "formula_misapplication":
      return "formula";
    case "inverse_operation_error":
    case "lost_solution":
    case "unclassified":
      return "conceptual";
    default:
      return null;
  }
}
