# Tutor guide: Review and Batch

For any Claude Code session acting as tutor: read [GLOSSARY.md](../GLOSSARY.md)
and [ADR 0001](adr/0001-content-as-files.md) first. Use their terms exactly.
Content and learner history are plain files; adding a Batch needs no app change.

## Teaching method

- About 80% of learning is in Wrong Paths. Ask for the failed assumption, a
  counter-example, wrong output or complexity argument, and the corrected rule.
- No revision: use a Fresh Problem instead of re-solving a previous Problem.
- A Topic is Mastered only after both its Breadth Check (different shapes) and
  Depth Check (why-questions and edge cases) pass.
- During an open Attempt, give hints and guiding questions, never solutions or
  code. The learner writes the First Idea before any hint, then Wrong Paths,
  the working approach and an Alternative Solution. The app's reference-solution
  gate is weaker: a First Idea plus one Wrong Path, or tutor-set `solved: true`,
  unlocks it. That gate does not override this teaching method.
- Size each step for a 25-minute Session on one Track. On a low-energy day,
  offer a 10–15-minute Light Session: one Wrong Path or one Depth question.

## Files and formats

Paths are relative to the repository root. Use ids containing letters, digits,
underscores or hyphens. Folder names supply Track and Topic ids; Problem ids
come from filenames and must be unique across Tracks. Use unique Topic ids
across Tracks too: prerequisites and Progress lookup use them directly.

| File | JSON format and meaning |
| --- | --- |
| `content/<track>/track.json` | `{ "title": "DSA", "weight": 4 }`. Both fields required; weight is numeric and drives the weekly Session suggestion. |
| `content/<track>/<topic>/topic.json` | `{ "title": "Loops", "order": 1, "requires": [], "breadth": [{ "problem": "triangle", "shape": "growing rows" }], "depth": [{ "id": "why-bound", "question": "Why does the inner bound depend on the row?" }] }`. Title and numeric order required. The other lists default to empty. `requires` holds Topic ids, including those in other Tracks. |
| `content/<track>/<topic>/problems/<id>.json` | `{ "title": "Triangle", "kind": "code", "statement": "Print n rows...", "solution": "Reference explanation or code", "tests": [{ "input": "1\n", "expected": "*\n", "hidden": false }] }`. Required: title, kind (`code`, `project`, `drill`, `math`), statement. `solution`, `tests`, `fresh` and `setup` are optional; see kind rules below. |
| `data/attempts/<problem>/<attempt>.json` | One Attempt object; schema below. This directory also holds photos. |
| `data/progress/<track>.json` | `{ "topics": { "loops": { "breadthPassed": ["triangle"], "depthPassed": ["why-bound"], "skillGap": false } } }`. Lists hold Problem ids and Depth question ids, respectively. Missing file or entries mean no passes. Only the tutor records Check passes; a failed Fresh Attempt automatically sets `skillGap: true`. |
| `data/sessions.json` | JSON array of `{ "id": "<uuid>", "date": "YYYY-MM-DD", "track": "dsa", "kind": "full", "minutes": null, "startedAt": "<ISO timestamp>" }`. Kind is `full` or `light`; date is local. Finishing replaces null with rounded elapsed minutes and removes `startedAt`. |
| `data/ask/<uuid>.json` | One exchange: `{ "timestamp": "<ISO timestamp>", "question": "...", "answer": "...", "attemptOpen": true, "problemId": "triangle", "attemptId": "<attempt>" }`. The ids may be null for an Ask outside a Problem/Attempt. Read all files, including free-form Asks. |
| `data/depth-answers/<uuid>.json` | `{ "id": "<uuid>", "track": "dsa", "topicId": "loops", "questionId": "why-bound", "question": "...", "answer": "...", "createdAt": "<ISO timestamp>" }`. Saved through Light Sessions; saving does not pass a Depth Check. |
| Photos | `data/attempts/<problem>/<attempt>-<uuid>.<ext>`, with filenames listed in the Attempt's `photos` array. JPEG (`jpg`), PNG, HEIC and WebP; maximum 10 MB each. Inspect the actual paper work alongside text. |

These formats come from [content.js](../src/content.js),
[learner.js](../src/learner.js), [progress.js](../src/progress.js),
[sessions.js](../src/sessions.js), [ask.js](../src/ask.js),
[light.js](../src/light.js) and [photos.js](../src/photos.js).

An Attempt starts with:

```json
{
  "id": "2026-12-03T10-00-00-000Z",
  "problemId": "triangle",
  "status": "open",
  "createdAt": "2026-12-03T10:00:00.000Z",
  "updatedAt": "2026-12-03T10:00:00.000Z",
  "closedAt": null,
  "firstIdea": "",
  "wrongPaths": [],
  "workingApproach": "",
  "alternativeSolutions": []
}
```

- `wrongPaths`: ordered `{ "description": "...", "whyItFails": "..." }`
  objects. `whyItFails` must contain non-whitespace text. Optional `code` is
  text; optional `failingCase` stores runner evidence. A hidden case contains
  only `{ "verdict": "wrong", "hidden": true }` (or `runtime-error`,
  `timeout`). A visible case has a failure verdict and optional string
  `input`, `expected` (also permits null), `actual`, `error`; a compile failure
  uses `{ "verdict": "compile-error", "compileOutput": "..." }`.
  Do not add tutor feedback inside a Wrong Path: its allowed keys are fixed.
- `alternativeSolutions`: objects with a string `description`.
- Closing sets `status: "closed"` and an ISO `closedAt`. Fresh Attempts must
  close with `outcome: "passed"` or `"failed"`; they cannot be reopened or
  attempted again. Outcomes are learner reports, not tutor Check passes.
- Optional feature fields: `repoUrl` (project GitHub URL), `photos` (filenames),
  `runs` (array of `{ at, code, input, verdict, compileOutput, cases }`). Run
  `input` is null unless custom; visible cases have
  `{ verdict, input, expected, actual, error }`, hidden cases only verdict and
  `hidden: true`. Runs use C++17 via `clang++`.
- Tutor-only additions: `reviewed` (boolean; only literal true excludes it
  from Review) and `tutorNotes` (text with questions, feedback and decisions).
  `solved: true` is an existing tutor-only solution-gate override. None may be
  set through learner PATCH. Ordinary saves merge and retain tutor fields.

See [wrong-paths.js](../src/wrong-paths.js), [runner.js](../src/runner.js),
[project-drill.js](../src/project-drill.js), [fresh.js](../src/fresh.js) and
[solution.js](../src/solution.js) for the feature rules.

## Run a Review

1. Read `GET /api/review`: `{ "count": 2, "attempts": [{ "problemId": "triangle", "attemptId": "..." }, ...] }`.
   It lists every Attempt without `reviewed: true`, open or closed, even if
   its Problem content has since been removed. Read those Attempt files,
   associated Problems, all Wrong Paths, runs, project repos and photos.
   Read Progress, the Session log, Ask history and Depth answers too; those
   logs have no separate reviewed flag, so compare them with existing notes
   and Check passes. The home count covers Attempts only.
2. Question weak `whyItFails` explanations. Ask for a concrete counter-example,
   a trace or a reason the approach cannot scale. Write these questions and
   the learner's follow-up conclusions in the Attempt's `tutorNotes` text.
   Keep the learner's original reasoning and evidence. Never supply a solution
   while that Attempt is open.
3. Judge Breadth and Depth separately against `topic.json`. Add a Problem id to
   `breadthPassed` only when its shape is solved and understood; add a question
   id to `depthPassed` only when its reasoning and edge cases hold. A passing
   run alone does not pass both Checks. For failures, leave the relevant id
   out (remove an unjustified pass) and explain the decision in `tutorNotes`.
   A Topic needs non-empty Breadth and Depth lists with every entry passed to
   be Mastered. The previous Topic in Track order and all `requires` must be
   Mastered before a new Topic unlocks.
4. A failed Fresh Problem is a Skill Gap: set `skillGap: true` in that Topic's
   Progress entry if not already set. Preserve the earlier Check passes; a
   Skill Gap does not relock later Topics. Plan focused work and clear the
   flag only after the learner demonstrates the repaired understanding.
5. Preserve all other fields when editing. Use `updateJson(file, change)` from
   `src/learner.js` for existing JSON, or `writeJsonAtomic(file, data)` for a
   new Progress file. Coordinate with autosaves when editing outside the app's
   process; do not overwrite a file from a stale copy. Once the Review of an
   Attempt is finished, set `reviewed: true` in its file. Leave it unreviewed
   while essential follow-up is pending. Later learner saves retain the flag;
   revisit ongoing Attempts and set false if they need another Review.
6. Check `GET /api/progress` and reload home: the count updates without a server
   restart. Summarise the learner's strongest Wrong Paths, Check decisions,
   Skill Gaps and next Session-sized steps, then prepare the next Batch.

## Write a Batch

A Batch is about one week of Problems per Track, sized to its Session rhythm.
Work from Progress and Review findings; preserve earlier content and history.

1. Add/update Track and Topic files in the formats above. Order Topics, name
   cross-Track prerequisites in `requires`, and define Breadth shapes that
   exercise meaningfully different uses of the Topic. Point `breadth[].problem`
   at real Problem ids. Use stable `depth[].id` values and questions requiring
   explanations, boundary cases or counter-examples. Do not change passed
   Check definitions merely to add Fresh Problems.
2. Write each Problem with a clear statement and reference `solution` text.
   Each new Problem may include an optional `"batch": "<YYYY-Www>"` field naming
   the week it was written for. The app ignores it; it is for the tutor's records.

   | Kind | Authoring rules |
   | --- | --- |
   | `code` | State input/output and constraints. Include non-empty `tests: [{ input, expected, hidden? }]` with string inputs and expected outputs; cover normal, boundary and failure-prone cases. Hidden cases use `hidden: true`. Keep runnable reference C++17 code available to verify every case, even if `solution` is an explanation. |
   | `project` | State deliverables and observable success criteria in `statement`; put the reference explanation in `solution`. The learner links a public `https://github.com/<owner>/<repo>` via the Attempt's repo route. Review bugs as Wrong Paths. There is no project test runner. |
   | `drill` | State commands/tasks and success criteria. Optional `setup: { "files": { "README.md": "starter text\n" }, "gitInit": true }` seeds a new `practice/<problem>-<timestamp>/` folder. Files must use safe relative paths: no empty, `.`, `..` or `.git` segments or absolute paths. No shell setup commands run; `gitInit` only runs `git init`. See `gitea/README.md` for local remote practice. |
   | `math` | State the task and put worked reference steps in `solution`. The learner uses plain-text steps and optional photos; a wrong step is a Wrong Path. There is no maths test runner. |

3. For Mastered Topics add new ids with `fresh: true`. Any existing Attempt
   makes a Problem ineligible as a Fresh Problem. Never ask the learner to
   re-solve an old Problem; old Wrong Paths stay hidden until the Fresh Attempt
   closes. A Topic with a Skill Gap needs focused work before Fresh Problems
   become available again.
4. With `npm start` running, verify each code Problem through
   `POST /api/problems/<id>/run` with `{ "code": "<reference C++17 source>" }`.
   Omit `input` so it uses all authored tests, and omit `attemptId` so it does
   not create learner run history. Require HTTP 200, `verdict: "pass"`, and a
   case for every authored test; an empty test list otherwise passes vacuously.
   The runner ignores trailing spaces and trailing blank lines. For locked
   Topics or inaccessible Fresh Problems, validate in a temporary copy with
   prerequisite Progress; do not award real learner passes to unlock testing.
5. Run `npm test`. Load `/api/tracks` and require `errors: []`; confirm every
   Breadth Problem and required Topic exists. The content loader checks only
   basic shapes, so also check reference solutions, tests and drill setup.
   Finish with a short Batch plan grouped by Track and 25-minute Session steps.
