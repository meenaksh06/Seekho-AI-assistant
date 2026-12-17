# Mistake Lab

**An adaptive maths reasoning coach. It finds exactly where a student's thinking broke down and teaches from that point.**

> *"We don't just check answers. We understand your thinking."*

Built as a take-home prototype for Seekho.

---

## 1. Problem statement

A Class 10 student uploads a photo of a maths question and their attempted solution. The system has to:

1. identify **exactly where** their thinking broke down, and
2. help them reach the correct answer **themselves**.

It has to work for a student who understands quickly *and* for one who stays confused and needs a different teaching approach.

## 2. Product vision

Most AI tutors find the right answer and explain it. That isn't the hard part of teaching. The hard part is working out **why this student couldn't find it**. Mistake Lab treats every wrong answer as a case to investigate:

- **Read**: a vision model transcribes the handwriting, scores how confident it is in each line, and asks the student to confirm anything it isn't sure of.
- **Verify**: a deterministic symbolic checker finds the **first transformation that changes the solution set**, and works out *how* it went wrong (for example "the 2 wasn't applied to the 3").
- **Teach**: a state machine opens with a Socratic question. It watches how the student replies and changes strategy (analogy, picture, smaller example, guided steps) only when the student actually needs it.

## 3. Why this is different from a normal AI tutor

| Typical "OCR + LLM" tutor | Mistake Lab |
|---|---|
| The LLM decides what is correct | **A symbolic verifier decides what is correct.** The LLM never judges the maths. |
| Marks the final answer wrong | Locates the **earliest** step that changes the solution set. Later steps are shown as *valid moves that inherit the error*. |
| Explains the solution straight away | Asks one focused question first. The verified path in the Thought Trace **unlocks only as the student solves it**. |
| Re-explains the same way, louder | **Switches strategy** on confusion: analogy → visual → step-by-step → simpler example. It never repeats a question. |
| "Great job!" after one right answer | Mastery needs **evidence**: a transfer question, an explanation in the student's own words, and no peeking at the solution. |
| Silently trusts OCR | Asks the student to confirm low-confidence lines, and asks for a clearer photo when it can't read the page. |

## 4. System architecture

```
 Browser (Next.js client)                  Server (Next.js route handlers)
 ─────────────────────────                 ──────────────────────────────────────────────
 Upload / type / sample  ──► POST /api/analyze ──► [1] Image understanding  (vision LLM, Zod)
                                                  [2] Step extraction + confidence gate
 Confirm-the-reading UI  ◄── needs_confirmation / unreadable / ok
        │
        └──────────────► POST /api/diagnose ──► [3] Mathematical verification (deterministic)
                                                  [4] Error diagnosis (mutation matching)
                                                      + optional LLM explanation, safety-checked
 Thought Trace UI        ◄── Diagnosis + structured result
        │
        └──────────────► POST /api/tutor ─────► [5] Teaching strategy selection (state machine)
                                                  [6] Student response evaluation
                                                      (symbolic maths, rules → LLM judge only for free text)
 Coach UI / Fingerprint  ◄── TutorSession       [7] Progress tracking (session evidence + browser history)
```

| Layer | Location |
|---|---|
| Parser → polynomial, solution sets, equivalence | `src/lib/math/` |
| Worked-solution generator (every line re-verified) | `src/lib/math/solver.ts` |
| Transformation classifier | `src/lib/diagnosis/classify.ts` |
| Earliest-error trace builder | `src/lib/diagnosis/diagnose.ts` |
| Verified explanation templates | `src/lib/diagnosis/explain.ts` |
| Provider abstraction (OpenAI-compatible, Gemini) | `src/lib/ai/provider.ts`, `providers.ts` |
| Zod schemas for every AI response and API body | `src/lib/ai/schemas.ts` |
| Extraction gate, explanation safety, understanding judge | `src/lib/ai/pipeline.ts` |
| Lesson plans (teaching content per error type) | `src/lib/tutor/plan.ts` |
| Tutor state machine + response evaluator | `src/lib/tutor/engine.ts` |
| UI | `src/components/` |

The tutor engine is a set of **pure functions** (`startSession`, `reply`, `requestHint`, `switchStrategy`, …). The API route is a thin wrapper around them, so the engine can be tested without a server or a model.

## 5. Technology choices

- **Next.js 15 (App Router) + TypeScript**: one deployable unit with UI and API routes. Works on Vercel with no other infrastructure.
- **Tailwind CSS + Framer Motion + Lucide**: custom "editorial notebook" design system: warm ivory paper, ink type, violet accent, orange for mistakes, green for verified reasoning.
- **KaTeX**: maths rendering, including inline maths inside the coach's sentences.
- **Zod**: validates every model response and every API body.
- **Hand-written algebra engine** instead of a CAS dependency. It keeps the AST (needed to tell *how* a bracket was mis-expanded) as well as the polynomial (needed to check meaning).
- **No database**: session state travels with each request. History lives in `localStorage`.
- **Vitest**: unit and evaluation tests.

## 6. AI pipeline

1. **Image understanding.** The photo is downscaled in the browser (max 1600px, JPEG) and sent to the server. The provider returns JSON with the question, the ordered steps, a **confidence per line**, an `illegible` flag, notes, and an optional `model_guess` of the error step.
2. **Extraction gate** (`gateExtraction`):
   - `overall_confidence < 0.45`, unreadable, no steps, or no question → **"please retake the photo"**. The system doesn't guess.
   - any line with confidence `< 0.8` or flagged illegible → **highlighted for confirmation**. The student must confirm or fix those lines before analysis can start.
   - otherwise the student still sees and confirms what was read.
3. **Mathematical verification.** Each line is parsed into an AST and a single-variable polynomial. Each transformation is checked: *does it preserve the solution set?* The first one that doesn't is the error. Linear and quadratic equations are supported.
4. **Diagnosis.** The verifier simulates common student mistakes on the previous line and checks which one reproduces the student's next line:
   - partial distribution: `2(x+3) → 2x+3`
   - partial division
   - termwise squaring: `(x+3)² → x²+9`
   - a single sign flip when moving a term across `=`
   - the wrong inverse operation
   - a lost root
   - an arithmetic slip
   If nothing matches, the error type is **`unclassified`** with low confidence, and the coach asks the student what they did instead of making up a cause.
5. **Explanation.** Verified templates are always available. With a provider configured and non-sample input, the model *rewrites* the explanation from the verifier's facts. Its output must pass safety checks, or the template is used instead:
   - schema-valid
   - no final answer
   - no blaming language
   - must refer to the student's actual line
   - must not call the wrong step correct
6. **Response evaluation.** Equations and numbers in a student's reply are **always checked symbolically**. For example, `6 + 2x = 14` is accepted as a corrected `2x + 6 = 14`. Concept answers are first classified by rules (confusion, misconception, concept evidence). The model judge is used **only** when the rules return "unclear" on a free-text explanation, and its judgement never covers arithmetic.
7. **Progress tracking.** Every session records evidence: spotted the mistake unaided, transfer confirmed, step corrected, explanation quality, hints used, solution revealed, peeked. Mastery is computed from this evidence.

**Confidence reported:** *cause confidence* (how sure the classifier is about **why**) and *localisation confidence* (how sure it is about **where**). Localisation confidence drops when OCR confidence was low or a line couldn't be parsed.

## 7. Adaptive teaching state machine

States: `DIAGNOSING → WAITING_FOR_STUDENT → QUICK_UNDERSTANDING | CONCEPTUAL_CONFUSION | HINT_PROVIDED → GUIDED_PRACTICE → CONCEPT_MASTERED | SOLUTION_REVEALED`

Checkpoints inside a lesson: `identify → (strategy → practice)? → fix_step → guided / solve → explain → done`

| Student signal | Engine response |
|---|---|
| Names the mistake ("I forgot to multiply 3 by 2") | `QUICK_UNDERSTANDING`, then "correct the step". Light scaffolding: "Now finish it yourself." |
| Confusion ("I don't understand…") | `CONCEPTUAL_CONFUSION`. Next **unused** strategy: analogy → visual → step-by-step → simpler example. Scaffolding becomes heavy (one small question at a time). |
| Gets an analogy right after being confused | Does **not** declare understanding. Runs a **transfer check** first (`GUIDED_PRACTICE`: "What is 3(2 + 4)?"). |
| Wrong answer / repeats the misconception | Climbs the **hint ladder** (nudge → concept → next step → full explanation). Level 4 explains the step and moves on. |
| Still confused after every strategy | `SOLUTION_REVEALED`: full verified solution, then still asks for an explanation. Mastery is capped at "emerging". |
| Writes a valid line early, or jumps ahead | Accepted symbolically. The engine skips ahead. |
| Final answer | Asks *why* ("Why did we multiply both terms by 2?"). Mastery needs a real explanation. |

Guards: the same tutor message is never posted twice in a row; the hint ladder is tested not to leak the answer before level 4; the "should have happened" panel and the verified path stay blurred until earned. The student can choose to peek, and the peek is recorded.

**Explain it another way:** the student can switch strategy at any time (analogy, visual, step-by-step, simpler example, guided practice). Each strategy is generated from the actual numbers in their problem: `k` bags of `x + b` chocolates, a `k × (x + b)` area model, a balance scale for transposition, a square diagram for `(a + b)²`.

## 8. The two demo scenarios

Same question for both: **Solve 2(x + 3) = 14**. Student work: `2(x+3)=14 → 2x+3=14 → 2x=11 → x=5.5`. First wrong transformation: `2(x+3) → 2x+3`.

**Demo A: Aarav (quick learner).** Socratic question → "Oh, I forgot to multiply 3 by 2." → "Exactly! That's the distributive property. Can you correct the first step?" → "2x + 6 = 14." → "Perfect. Now finish it yourself." → "x = 4." → "Exactly right. Can you tell me why we multiplied both terms by 2?" → `CONCEPT_MASTERED`. No strategies were needed.

**Demo B: Riya (needs guidance).** Gentler opener → "I don't understand why 3 should also be multiplied." → **chocolate-bag analogy with a drawing** → "Two x and six chocolates?" → "Exactly! So mathematically, that's 2x + 6." → **transfer check** "What is 3(2 + 4)?" → "18?" → back to the original, **one step at a time** (expand → subtract 6 → divide) → verified check `2(4 + 3) = 14` → explanation → `CONCEPT_MASTERED`, with a note to revisit the topic in a few days.

The two paths differ because **Riya's replies differ**, not because of her name. The engine has no per-student scripts. A profile only sets the tone of the first question, and the reason is shown in the UI: Riya's demo history includes a previous distribution error. Click *"I don't understand."* in Aarav's session and he gets Riya's path. Type a wrong answer and the hint ladder starts. The suggested-reply chips are only there so the demo can be reproduced.

## 9. Demo instructions

1. `npm install && npm run dev`, then open http://localhost:3000
2. Click **Aarav** or **Riya** under *Run a demo*.
3. Click the purple **"Aarav says / Riya says"** chip to play the scripted reply, or type your own.
4. In the **Thought Trace**, click the circled step to open *What happened here?*
5. Try **Hint ladder**, **Explain it another way**, and **Show the full solution**.
6. When the coach finishes, complete the **Final reflection** and the practice question (answers are checked by substitution).
7. Under **Type your working**, try the other samples: sign error, arithmetic slip, wrong inverse operation, formula misapplied, unfinished working, fully correct.
8. With an API key set, use **Upload a photo** to go through the real vision pipeline, including line confirmation.

## 10. Tests and outcomes

`npm test` runs 30 tests: **30/30 passing**.

| # | Case | Asserted outcome |
|---|---|---|
| 1 | Correct solution | verdict `correct`, no step flagged |
| 2 | Distribution error | error at step 2 (`distribution_error`); later steps `carried_forward`; expected line `2x + 6 = 14` |
| 3 | Sign error | `sign_error` / transposition at the earliest step |
| 4 | Arithmetic error | `arithmetic_error` at step 2 |
| 5 | Missing step | verdict `incomplete`, last step `needs_attention` |
| 6 | Incorrect formula | `(x+3)² → x²+9` detected as `formula_misapplication` |
| 7 | Unreadable handwriting | gate returns `unreadable`; partly-legible input → `needs_confirmation` with the right line index |
| 8 | Ambiguous question | `cannot_verify`, no invented diagnosis |
| 9 | Incorrect reply to a hint | hint level escalates 1 → 2 |
| 10 | Repeated "I don't understand" | 4 distinct strategies, then reveal; no repeated messages; mastery not "demonstrated" |
| 11 | Provider timeout | `status: error, code: timeout`, never reported as success |
| 12 | Invalid structured output | retried once with validation errors, then `invalid_output` |
| + | Hint ladder leak | levels 1–3 never contain `x = 4` or `4` |
| + | Final solution | verified by substitution: `2(4 + 3) = 14` |
| + | Demo A / Demo B | exact dialogue reproduced; different state histories |
| + | Unclassified error | localised, but cause confidence < 0.5 (no invented cause) |
| + | Explanation safety | rejects answer leaks and blaming language |
| + | Symbolic reply checking | `6 + 2x = 14` accepted as the corrected step |

Both journeys, the typed flow, demo-mode upload and the 390px mobile layout were also run in headless Chrome against a production build. No console errors.

## 11. What's real model and what's deterministic (honesty section)

| Capability | Without API key (demo mode) | With API key |
|---|---|---|
| Reading a photo | **Not available.** The UI says so and offers typing instead. Nothing is faked. | Vision model + Zod + confidence gate + student confirmation |
| Finding where the error is | Deterministic symbolic verifier | Same: **the model is never trusted for correctness** |
| Classifying the error | Deterministic mutation matching | Same. The model's own guess is requested only as a cross-check. |
| Explaining the mistake | Verified templates | Model-written, safety-checked, with template fallback. Sample scenarios always use templates so the demo is reproducible. |
| Tutor dialogue and strategies | Deterministic state machine with templated, problem-specific content | Same. The model only judges free-text explanations the rules can't classify. |
| Learning history | Demo profiles are **clearly labelled illustrative data**. Your own history is stored only in this browser. | Same |

## 12. Known limitations

- The verifier handles **single-variable linear and quadratic equations**. Geometry, word problems, inequalities, simultaneous equations and expressions without `=` are not verified; the system says so instead of guessing.
- Error-cause detection covers the common Class 10 mistake families listed above. Anything else is reported as `unclassified`.
- The richest teaching content (bags analogy, area model, numeric transfer items) is written for the **distributive property**. Other error types have smaller strategy sets.
- Rule-based understanding detection is keyword- and pattern-based. Without a model it can miss creative phrasings; these default to "unclear", which leads to a gentle hint.
- Session state is sent by the client on each request. That is fine for a prototype; production would store it server-side, signed.
- The vision path depends on the configured model's handwriting accuracy, which is why confirmation is mandatory.

## 13. Future improvements

- Server-side sessions and real longitudinal fingerprints, with spaced re-checks of "emerging" concepts.
- Use a CAS (e.g. SymPy in a worker) to cover rational equations, inequalities and systems.
- Bounding boxes from the vision model, so the Thought Trace can circle the mistake *on the photo itself*.
- Hindi and Hinglish replies (the evaluator is pattern-based and easy to localise).
- Teacher dashboard: misconception heat-map across a class.
- An evaluation harness over a labelled set of real student photos to measure OCR and diagnosis accuracy.

## 14. Setup and deployment

```bash
# Requirements: Node 18.18+ (tested on Node 22)
npm install
npm run dev          # http://localhost:3000
npm test             # 30 tests
npm run typecheck    # tsc --noEmit
npm run build && npm start
```

**Environment variables** (copy `.env.example` to `.env.local`; all optional; server-side only):

| Variable | Purpose |
|---|---|
| `AI_PROVIDER` | `gemini` \| `openai` \| `demo`. Auto-detected from whichever key is set. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Google Gemini (default model `gemini-2.5-flash`) |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | Any OpenAI-compatible vision chat-completions API (default `gpt-4o`) |
| `AI_TIMEOUT_MS` | Per-call timeout (default 30000) |

With no keys, the app runs fully in **demo mode**: both scenarios, typed working, Thought Trace, tutor, reflection and fingerprint all work.

**Vercel:** import the repository and add the environment variables you want. No build settings or database are needed. Model calls run in Node route handlers (`maxDuration` 30–60s). Keys are never sent to the browser; `/api/health` reports only the mode and the model name.

## 15. Assumptions made

- Input is a Class 10 algebra question with **one equation** and a **line-by-line** written solution.
- "Where the thinking broke down" means **the first transformation that changes the solution set**. Later lines that are valid algebra are credited as valid moves.
- Copying the question as the first line counts as a starting point, not a step.
- A correct final answer reached in one jump is accepted, but flagged as "needs attention", since showing steps is part of learning.
- The demo profiles' history is illustrative and labelled as such. With only one real attempt, the app explicitly says it has too little data to call anything a pattern.
