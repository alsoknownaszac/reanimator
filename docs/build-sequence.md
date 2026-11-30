# Reanimator — Build Sequence

Status: v1 · 2026-11-27 · Source: `docs/plan.md` · Delivery model: one owner running Kiro (IDE) as builder, Claude as tech lead reviewing every Report. Estimates are Kiro working hours for that model and are not transferable.

**Calendar:** Fri 11-28 → Thu 12-03 build; Fri 12-04 submit (deadline 11 PM Lagos). Needs ~6.5 Kiro-hours per day.

| #   | Step                                                             | Est. h  | Target day    | Review                              | Status | Actual |
| --- | ---------------------------------------------------------------- | ------- | ------------- | ----------------------------------- | ------ | ------ |
| 01  | Walking skeleton + CI + first deploy                             | 3       | Sat 28        | advisory                            | ✓      | 3.5    |
| 02  | Workbook model + SheetJS adapter (+ arithmetic match diagnostic) | 3       | Fri 28        | advisory                            | ☐      |
| 03  | Formula parser + dependency graph + I/O inference                | 4       | Sat 29        | advisory                            | ☐      |
| 04  | Code generator + runtime helpers                                 | 6       | Sat 29–Sun 30 | **blocking: design reviewed first** | ☐      |
| 05  | Proof engine (cached + scenario)                                 | 5       | Sun 30–Mon 1  | **blocking: design reviewed first** | ☐      |
| 06  | Detectors + reports + zip                                        | 3       | Mon 1         | advisory                            | ☐      |
| 07  | Complete API + OpenAPI + deploy                                  | 3       | Mon 1         | advisory                            | ☐      |
| 08  | Kiro Power (MCP server + steering)                               | 4       | Tue 2         | blocking audit                      | ☐      |
| 09  | Frontend (single page)                                           | 5       | Tue 2–Wed 3   | advisory                            | ☐      |
| 10  | Hardening, corpus run, README, demo fixtures                     | 2       | Wed 3         | advisory                            | ☐      |
| —   | Submission: video, Kiro write-up, blog, social, Devpost form     | (owner) | Thu 3–Fri 4   | —                                   | ☐      |
|     | **Total**                                                        | **38**  |               |                                     |        |

**Critical path:** 01 → 02 → 03 → 04 → 05 → 07 → 09. Step 08 can run after 05. Step 06 after 05.
**Most likely to overrun:** 04 (Excel semantics) and 05 (scenario domains). Contingency lives there.
**Cut in this order if behind:** Should-items in plan §3 → Step 10 corpus run → frontend polish (keep upload/results/download only) → Power reduced to one tool (`reanimate_prove`). Never cut: tests, the cached-value check, wording rules.

---

## How to run a step in Kiro (same prompt every time — change only the step number)

Open a **new Kiro chat** per step and paste:

```
Read .kiro/steering/*.md, docs/plan.md and docs/build-sequence.md first. We are executing Step NN.
1. Create .kiro/specs/NN-<slug>/requirements.md containing the Step NN requirements from docs/build-sequence.md copied exactly (they are owner-approved; do not change them).
2. Generate design.md and tasks.md for that spec, consistent with docs/plan.md §4–§6.
3. If Step NN is marked "design reviewed first", STOP here and give the Report with the full design.md. Otherwise continue.
4. Execute the tasks test-first: write each test, run it and record the failing output, implement, re-run. Run the full gate.
5. Update the Status column for Step NN in docs/build-sequence.md and record actual hours.
6. Commit "Step NN: <title>". Do not push.
Stop conditions: any requirement ambiguous or in conflict with docs/plan.md; any change to the API contract in plan §5; elapsed time over 1.5× the estimate; a test you cannot make pass after one focused repair attempt. On a stop condition, stop and report.
Give the Report.
```

---

## Step 01 — Walking skeleton + CI + first deploy

**Delivers:** a deployed Fastify service with health routes, Swagger, error envelope and CI. **Est:** 3 h.

Requirements

- R1.1 THE SYSTEM SHALL expose `configureApp()` in `src/app.ts` that builds the Fastify instance; `src/main.ts` and every test SHALL use it (no copied bootstrap).
- R1.2 WHEN `GET /health/live` is called THE SYSTEM SHALL return 200 `{ "status": "ok" }`. WHEN `GET /health/ready` is called THE SYSTEM SHALL return 200 when config is valid.
- R1.3 WHEN any route throws an expected domain error THE SYSTEM SHALL return the error envelope with the mapped status; WHEN an unexpected error occurs THE SYSTEM SHALL return 500 `INTERNAL` with no stack trace; every response SHALL carry `X-Request-Id`.
- R1.4 WHEN the service starts with an invalid env THE SYSTEM SHALL exit non-zero naming the invalid variable (zod).
- R1.5 THE SYSTEM SHALL serve Swagger UI at `/docs` and write `docs/openapi.json` via `npm run openapi:write`; `npm run openapi:check` SHALL fail if it differs from the committed file.
- R1.6 THE SYSTEM SHALL apply helmet headers, a CORS allowlist from `CORS_ORIGINS`, a 10 MB body limit and pino logs with request IDs.
- R1.7 A GitHub Actions workflow SHALL run the full gate on every push. A second workflow SHALL GET `/health/live` on the deployed URL every 10 minutes (`DEPLOY_URL` repository variable).
- R1.8 Update `.kiro/steering/tech.md` per ADR-0001 (remove Prisma/Neon for v1; note in-memory cache) and add `docs/adr/0001-no-database-v1.md` if not present.

Tests: TC-HEALTH-01/02, TC-ERR-01 (envelope), TC-ERR-02 (no stack), TC-CFG-01, TC-OPENAPI-01 (drift).
Done when: gate green; owner has created the Render service and the deployed `/health/live` returns 200 (owner pastes the URL).
**Owner action in this step:** create a Render Free web service from the GitHub repo (build `npm ci && npm run build`, start `node dist/main.js`) and paste the URL to Kiro and the tech lead.

## Step 02 — Workbook model + SheetJS adapter

**Delivers:** file bytes → pure `Workbook` model, safely. **Est:** 3 h.

- R2.1 THE SYSTEM SHALL define in `src/domain/workbook/` a `Workbook` model: sheets (name, used range), cells (address, value type, value, formula string without "=", cached value), defined names, date system.
- R2.2 `src/adapters/sheetjs/` SHALL be the only module importing `xlsx`; it SHALL call `set_fs` and `set_cptable` (spike finding) and accept bytes, never paths.
- R2.3 WHEN the bytes are not `.xls`/`.xlsx` by magic bytes THE SYSTEM SHALL raise `UNSUPPORTED_FILE_TYPE`; WHEN parsing fails raise `WORKBOOK_UNREADABLE`; WHEN no formula cells exist raise `NO_FORMULAS`.
- R2.4 THE SYSTEM SHALL reject zip archives whose declared uncompressed size exceeds 100 MB (zip-bomb guard) and SHALL NOT evaluate external links or VBA.
- R2.5 THE SYSTEM SHALL build all test workbooks in code (SheetJS) — no corpus files in tests.
- R2.6 **Diagnostic (spike open item):** add `npm run diag:arith` that runs the spike equivalence harness restricted to formula cells with **no function call**, over the local corpus, and prints cells compared / matched / top 10 mismatch signatures. Record the result in the Report and in `docs/evidence/arith-diagnostic.md`. If the match rate is below 95%, list the cause of each top signature. (Diagnostic only; not a gate.)
  Tests: TC-WB-01..05 (each value type, cross-sheet, defined names, date system), TC-WB-06 (magic bytes), TC-WB-07 (zip-bomb), GOLD fixtures builder `test/fixtures/build.ts` with the 5 golden workbooks from plan §6.

## Step 03 — Formula parser + dependency graph + I/O inference

**Delivers:** AST for every formula, graph, inferred inputs/outputs, unsupported list. **Est:** 4 h.

- R3.1 THE SYSTEM SHALL tokenize and parse Excel formulas into an AST supporting: numbers, strings, booleans, error literals, cell refs (A1, $A$1, Sheet!A1, 'Sheet Name'!A1), ranges, defined names, unary/binary operators with Excel precedence (including `%`, `^`, `&`, comparisons), function calls with nested arguments.
- R3.2 FOR ANY AST in the supported grammar, print(parse(s)) re-parsed SHALL equal the AST (round-trip property).
- R3.3 WHEN a formula contains an unsupported construct (array formula, unsupported function, external reference, volatile function) THE SYSTEM SHALL record the cell in `unsupported` with a specific reason code and SHALL treat it as unreproducible along with every cell that depends on it.
- R3.4 THE SYSTEM SHALL build a dependency graph and detect cycles (cells in a cycle → unsupported `CIRCULAR_REFERENCE`).
- R3.5 Inputs SHALL be non-formula cells referenced (directly or via ranges) by at least one supported formula; outputs SHALL be formula cells not referenced by any other formula. Each input SHALL carry an inferred domain: number (with observed value), text, boolean, date.
- R3.6 THE SYSTEM SHALL produce a topological order of supported formula cells.
- R3.7 The supported function set SHALL be a single exported constant generated from `spike/REPORT.md` ship tier (plus stretch tier only if the owner approves later).
  Tests: TC-PARSE-01..10, PROP-PARSE-01 (round-trip), TC-GRAPH-01..05 (inputs, outputs, cycle, unsupported propagation, topo order), GOLD-01..05 analysis snapshots.

## Step 04 — Code generator + runtime helpers ⛔ design reviewed first

**Delivers:** `model.ts` for any supported workbook. **Est:** 6 h.

- R4.1 THE SYSTEM SHALL emit one TypeScript module per workbook with `Inputs`, `Outputs` interfaces and a pure `compute(inputs): Outputs`, assignments in topological order, compiling under `tsc --strict` with no imports.
- R4.2 Identifiers SHALL be derived from sheet + address (`calc_D10`), with a label-based alias in a JSDoc comment when an adjacent text label exists.
- R4.3 Runtime helpers SHALL be emitted inline and implement Excel semantics: blank→0/"" coercion, boolean coercion, tagged error values that propagate through operators and functions, ROUND half away from zero, 1900 date serials, comparison rules across types, and each ship-tier function.
- R4.4 FOR ANY supported function f and FOR ANY random arguments in its domain, the emitted helper SHALL equal HyperFormula's result within tolerance (property test per function).
- R4.5 Codegen SHALL be deterministic: same input → byte-identical output.
- R4.6 Each emitted file SHALL start with the header comment from plan §4.
  Tests: TC-CG-01..N (one per helper, including error and blank cases), PROP-CG-<FN> per supported function, PROP-CG-DET (determinism), TC-CG-TSC (emitted GOLD-01 model compiles with `tsc --strict`).

## Step 05 — Proof engine ⛔ design reviewed first

**Delivers:** the proof. **Est:** 5 h.

- R5.1 Cached-value check: THE SYSTEM SHALL execute the generated `compute` with the workbook's own input values and compare every output and intermediate cell to Excel's cached value using `compareValues` (spike `compare.ts`, ported to `src/domain/prove/`).
- R5.2 Scenario check: THE SYSTEM SHALL generate N scenarios (default 500, max 2,000) with fast-check from each input's inferred domain (numbers within ±10× the observed magnitude, including 0 and negatives; text from observed values; booleans), run generated code and HyperFormula on each, and compare outputs; record seed, scenarios run, and up to 10 counterexamples (inputs + both outputs).
- R5.3 A cell SHALL be reported "reproduced" only if its cached-value check matched. The summary SHALL state `reproduced: { cells, of }`.
- R5.4 THE SYSTEM SHALL run generated code in-process via a sandboxed function constructor over the emitted source with no access to `require`, `process`, `globalThis` or I/O, and a 5-second total time limit.
- R5.5 THE proof SHALL be reproducible: same file + overrides + seed → identical proof JSON.
  Tests: TC-PROVE-01..06, PROP-PROVE-01 (a deliberately mutated generated model is caught by the cached check), GOLD-01..05 proof snapshots, TC-PROVE-SANDBOX (emitted code calling `process.exit` fails safely).

## Step 06 — Detectors + reports + zip

**Est:** 3 h.

- R6.1 Implement `HARDCODED_CONSTANT`, `ODD_ONE_OUT`, `DIV_BY_ZERO_RISK` per spike design; messages use "flagged a likely error" + rule.
- R6.2 Build `proof.json`, `health.json` and a human `README.md` (what was reproduced, what was not and why, how to run tests, wording rules).
- R6.3 Emit `model.test.ts` (Vitest) encoding the cached-value case and the first 50 scenarios as fixtures.
- R6.4 Zip `model.ts`, `model.test.ts`, `README.md`, `proof.json`, `health.json`; deterministic ordering.
  Tests: TC-DET-01..06 (each rule fires / does not fire), GOLD-04 (planted errors all flagged), TC-ZIP-01, TC-ZIP-02 (unzipped package's `model.test.ts` passes when run).

## Step 07 — Complete API + OpenAPI + deploy

**Est:** 3 h.

- R7.1 Implement every route in plan §5 with request/response schemas and the listed error codes; `id` = sha256; in-memory TTL store (ADR-0001).
- R7.2 Rate limit uploads 20 / 10 min / IP; multipart with 10 MB limit.
- R7.3 `docs/openapi.json` and `docs/errors.md` regenerated; drift check green.
- R7.4 Deploy; owner verifies `E2E-01` (upload GOLD-01 to the live URL, reanimate, download) and pastes output.
  Tests: TC-API-01..10 (each route, each error), FLOW-01..05, TC-API-AUTHZ (none needed; assert no route other than listed exists).

## Step 08 — Kiro Power · blocking audit

**Est:** 4 h.

- R8.1 `src/power/` SHALL implement an MCP server (stdio, official MCP TypeScript SDK) exposing `reanimate_analyze(path)`, `reanimate_generate(path, outDir, inputs?, outputs?)`, `reanimate_prove(path, scenarios?, seed?)`, reusing domain + adapters.
- R8.2 `reanimate_generate` SHALL write only inside `outDir` and refuse paths outside the workspace.
- R8.3 Package as a Kiro Power under `.kiro/powers/reanimator/` (or the structure the installed Kiro version requires — verify from Kiro docs and record the source): MCP config, a steering file telling Kiro when and how to use the tools (analyze → confirm I/O with the user → generate → prove → show results using the wording rules), and a hook that re-runs `reanimate_prove` when a tracked `.xlsx` changes.
- R8.4 Document install and a 2-minute walkthrough in `docs/kiro-power.md`.
  Tests: TC-POWER-01..04 (each tool via MCP client in-process), TC-POWER-PATH (path escape refused). `/audit-step 08`.

## Step 09 — Frontend (single page)

**Est:** 5 h.

- R9.1 `web/` single page served by Fastify at `/`: upload (drag-and-drop), analysis view (sheets, inputs/outputs list with toggles, unsupported list), reanimate button, results (reproduced X of Y, scenarios agreed, counterexamples, health findings, generated code preview with syntax highlighting), download.
- R9.2 Uses only the public API. Handles every error code with a human message. Re-uploads transparently on `ANALYSIS_NOT_FOUND`.
- R9.3 Theme: dark, restrained "laboratory" Frankenstein styling (green phosphor accents), accessible contrast, keyboard operable. Wording rules enforced in all copy.
  Tests: TC-WEB-01 (build), a Playwright smoke if time (`E2E-02`), otherwise manual checklist in the Report with screenshots.

## Step 10 — Hardening, corpus run, README, demo fixtures

**Est:** 2 h.

- R10.1 `npm run corpus` over local Enron files → `docs/evidence/corpus-run.md` (counts only: files processed, outputs reproduced of total, scenarios agreed, findings by rule).
- R10.2 Root `README.md`: what it is, live URL, how to run, how Kiro was used (link `docs/kiro-usage.md` draft), licence GPLv3 visible.
- R10.3 `docs/handover.md`: what is real, known limits, not verified list.
- R10.4 Export the 5 golden workbooks to `demo/` as `.xlsx` for the video.
- R10.5 Final gate, final deploy, E2E-01 re-run.
