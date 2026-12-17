import type { ErrorType } from "../diagnosis/types";
import type { GuidedStep } from "../math/solver";

export type TutorState =
  | "DIAGNOSING"
  | "WAITING_FOR_STUDENT"
  | "QUICK_UNDERSTANDING"
  | "CONCEPTUAL_CONFUSION"
  | "HINT_PROVIDED"
  | "GUIDED_PRACTICE"
  | "CONCEPT_MASTERED"
  | "SOLUTION_REVEALED";

export const STATE_LABEL: Record<TutorState, string> = {
  DIAGNOSING: "Diagnosing",
  WAITING_FOR_STUDENT: "Waiting for you",
  QUICK_UNDERSTANDING: "Quick understanding",
  CONCEPTUAL_CONFUSION: "Changing approach",
  HINT_PROVIDED: "Hint given",
  GUIDED_PRACTICE: "Guided practice",
  CONCEPT_MASTERED: "Concept mastered",
  SOLUTION_REVEALED: "Solution revealed",
};

export type Strategy = "socratic" | "analogy" | "visual" | "step_by_step" | "simpler_example" | "guided_practice";

export const STRATEGY_LABEL: Record<Strategy, string> = {
  socratic: "Socratic question",
  analogy: "Real-life analogy",
  visual: "Visual explanation",
  step_by_step: "Step-by-step",
  simpler_example: "Simpler example",
  guided_practice: "Guided practice",
};

export type CheckpointId = "identify" | "strategy" | "practice" | "fix_step" | "guided" | "solve" | "explain" | "done";

export type VisualSpec =
  | { kind: "bags"; groups: number; perGroupVar: string; perGroupExtra: string }
  | { kind: "area"; height: string; widths: string[]; products: string[] }
  | { kind: "balance"; left: string; right: string; action: string }
  | { kind: "square"; terms: [string, string] }
  | { kind: "steps"; lines: string[]; check?: string | null };

export type Expectation =
  | { type: "concept"; patterns: string[]; misconceptionPatterns?: string[] }
  | { type: "terms"; terms: string[]; expression: string; misconceptionExpression?: string }
  | { type: "number"; value: number; misconception?: number }
  | { type: "any" };

export interface StrategyContent {
  strategy: Strategy;
  intro: string;
  question: string;
  visual?: VisualSpec;
  expect: Expectation;
  success: string;
  correction: string;
}

export interface PracticeItem {
  prompt: string;
  answer: number;
  misconception: number;
  explainWrong: string;
  worked: string;
}

export interface LessonPlan {
  errorType: ErrorType;
  concept: string;
  variable: string;
  ordinal: string;
  startLine: string;
  wrongLine: string;
  correctedLine: string | null;
  correctedExpression: string | null;
  wrongExpression: string | null;
  finalValues: number[];
  finalAnswerText: string;
  checkText: string | null;
  fullSolution: string[];
  openers: { direct: string; gentle: string };
  skipIdentify: boolean;
  identify: { expect: Expectation; successQuick: string; successAfterSupport: string; misconceptionFeedback: string };
  fixStep: { promptLight: string; promptHeavy: string; successLight: string; misconceptionFeedback: string };
  guided: GuidedStep[];
  strategies: StrategyContent[];
  practice: PracticeItem[];
  hints: { identify: string[]; fix_step: string[] };
  solve: { successLight: string; successHeavy: string };
  explain: { questionLight: string; questionHeavy: string; strong: string[]; partial: string[]; success: string; partialReply: string };
  reflection: {
    originalMistake: string;
    correctConcept: string;
    takeaway: string;
    practiceQuestion: { question: string; answers: number[]; variable: string };
  };
}

export interface TutorMessage {
  id: string;
  role: "tutor" | "student";
  text: string;
  tone?: "question" | "praise" | "hint" | "explain" | "reveal" | "check" | "note";
  strategy?: Strategy;
  hintLevel?: number;
  visual?: VisualSpec;
  evaluation?: string;
}

export type Mastery = "not_yet" | "emerging" | "demonstrated";

export interface TutorSession {
  plan: LessonPlan | null;
  profileId: string | null;
  state: TutorState;
  stateHistory: TutorState[];
  messages: TutorMessage[];
  checkpoint: CheckpointId;
  guidedIndex: number;
  activeStrategy: Strategy | null;
  strategiesUsed: Strategy[];
  strategyMisses: number;
  returnTo: CheckpointId | null;
  practiceIndex: number;
  practiceMisses: number;
  scaffold: "light" | "heavy";
  hintLevels: Record<string, number>;
  counters: { confusion: number; incorrect: number; hints: number; studentTurns: number };
  evidence: {
    identifiedIndependently: boolean;
    transferConfirmed: boolean;
    correctedStep: boolean;
    solvedIndependently: boolean;
    explanationQuality: "none" | "partial" | "strong";
    solutionRevealed: boolean;
  };
  /** How many lines of the correct path are visible in the Thought Trace. */
  unlockedLines: number;
  conceptRevealed: boolean;
  completed: boolean;
  mastery: Mastery;
  masteryNote: string;
}

export type EvaluationKind =
  | "correct"
  | "partial"
  | "misconception"
  | "incorrect"
  | "confused"
  | "unclear"
  | "hint_request"
  | "progress"
  | "ahead";

export interface Evaluation {
  kind: EvaluationKind;
  source: "deterministic" | "model";
  evidence: string;
  /** For "ahead"/"progress": the guided index the student has reached (-1 = final answer reached). */
  reachedIndex?: number;
  feedback?: string;
}
