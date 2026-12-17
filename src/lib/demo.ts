import type { MisconceptionCategory } from "./diagnosis/types";

export interface SampleProblem {
  id: string;
  label: string;
  kind: string;
  question: string;
  steps: string[];
}

/** The canonical take-home problem plus extra samples that exercise each error type. */
export const SAMPLES: SampleProblem[] = [
  {
    id: "distribution",
    label: "2(x + 3) = 14",
    kind: "Distribution error",
    question: "Solve 2(x + 3) = 14.",
    steps: ["2(x + 3) = 14", "2x + 3 = 14", "2x = 11", "x = 5.5"],
  },
  {
    id: "sign",
    label: "3x + 5 = 20",
    kind: "Sign error",
    question: "Solve 3x + 5 = 20.",
    steps: ["3x + 5 = 20", "3x = 20 + 5", "3x = 25", "x = 25/3"],
  },
  {
    id: "arithmetic",
    label: "4(x − 2) = 20",
    kind: "Arithmetic slip",
    question: "Solve 4(x − 2) = 20.",
    steps: ["4x − 8 = 20", "4x = 26", "x = 6.5"],
  },
  {
    id: "inverse",
    label: "5x − 4 = 21",
    kind: "Wrong inverse operation",
    question: "Solve 5x − 4 = 21.",
    steps: ["5x − 4 = 21", "5x = 25", "x = 20"],
  },
  {
    id: "formula",
    label: "(x + 3)² = 25",
    kind: "Formula misapplied",
    question: "Solve (x + 3)² = 25.",
    steps: ["(x + 3)² = 25", "x² + 9 = 25", "x² = 16", "x = 4"],
  },
  {
    id: "incomplete",
    label: "2(x + 5) = 18",
    kind: "Unfinished working",
    question: "Solve 2(x + 5) = 18.",
    steps: ["2x + 10 = 18", "2x = 8"],
  },
  {
    id: "correct",
    label: "3(x + 2) = 21",
    kind: "Fully correct",
    question: "Solve 3(x + 2) = 21.",
    steps: ["3(x + 2) = 21", "3x + 6 = 21", "3x = 15", "x = 5"],
  },
];

export interface HistoryItem {
  when: string;
  category: MisconceptionCategory;
  status: "corrected" | "recurring";
  note: string;
}

export interface StudentProfile {
  id: "aarav" | "riya";
  name: string;
  tag: string;
  initials: string;
  openerStyle: "direct" | "gentle";
  openerReason: string;
  blurb: string;
  /** Clearly-labelled illustrative history for the demo — not real student data. */
  demoHistory: HistoryItem[];
  /** Suggested replies per tutor prompt, so the scripted demo is reproducible (students can still type anything). */
  script: Record<string, string>;
  reflection: string;
  practiceAnswer: string;
}

export const PROFILES: Record<StudentProfile["id"], StudentProfile> = {
  aarav: {
    id: "aarav",
    name: "Aarav",
    tag: "Quick learner",
    initials: "A",
    openerStyle: "direct",
    openerReason: "No recurring misconceptions in the demo profile → open with a direct, pointed question.",
    blurb: "Spots his own slips once they're pointed at. Needs a nudge, not a lecture.",
    demoHistory: [
      { when: "Demo · 3 weeks ago", category: "sign", status: "corrected", note: "Moved +5 across “=” without flipping the sign; fixed it after one hint." },
      { when: "Demo · 1 week ago", category: "arithmetic", status: "corrected", note: "Wrote 14 − 6 = 9; caught it by substituting back." },
    ],
    script: {
      identify: "Oh, I forgot to multiply 3 by 2.",
      fix_step: "2x + 6 = 14.",
      solve: "x = 4.",
      explain: "Because the 2 multiplies everything inside the bracket, so both x and 3 get doubled.",
    },
    reflection: "I only multiplied the x by 2 and forgot the 3, so my whole equation changed.",
    practiceAnswer: "x = 6",
  },
  riya: {
    id: "riya",
    name: "Riya",
    tag: "Needs more guidance",
    initials: "R",
    openerStyle: "gentle",
    openerReason: "Distribution has come up before in the demo profile → open with a gentler, open question.",
    blurb: "Thinks carefully but loses confidence when a rule feels arbitrary. Learns best from pictures and small steps.",
    demoHistory: [
      { when: "Demo · 2 weeks ago", category: "distribution", status: "recurring", note: "Wrote 3(x − 1) as 3x − 1 — same pattern as today." },
      { when: "Demo · 10 days ago", category: "transposition", status: "corrected", note: "Moved −4 across “=” as −4; corrected with the balance-scale picture." },
    ],
    script: {
      identify: "I don't understand why 3 should also be multiplied.",
      "strategy:analogy": "Two x and six chocolates?",
      "practice:0": "18?",
      fix_step: "2x + 6",
      "guided:0": "6",
      "guided:1": "x = 4",
      explain: "Because there are two groups of (x + 3), so the 3 gets doubled too.",
    },
    reflection: "I multiplied only the x, but the 2 has to multiply the 3 as well.",
    practiceAnswer: "x = 6",
  },
};

export const PRACTICE_NEXT: Record<MisconceptionCategory, string> = {
  distribution: "Expand 3–4 brackets with a negative inside, e.g. −2(x − 5), saying “times each term” aloud.",
  sign: "Solve equations where terms must cross “=”, and circle each sign before moving it.",
  transposition: "Practise rewriting “+ a” as “− a on the other side” using the balance-scale picture.",
  arithmetic: "Substitute every final answer back into the original equation — it takes 10 seconds.",
  formula: "Expand (a + b)² by writing (a + b)(a + b) first, then multiply out all four terms.",
  conceptual: "Revisit inverse operations: for each step, name the operation and its exact opposite.",
};
