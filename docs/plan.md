# Reanimator — Build Plan (compressed planning set)

Status: v1 · 2026-11-27 · Owner: Collins Amayo · Builder: Kiro
Deadline: Kiroween 2026 submission, Fri 2026-12-04 2:00 PM PT (11:00 PM Lagos). Target submit: Thu 2026-12-03.

This single document replaces the separate brief / PRD / user stories / architecture / API contract / test plan / DoD for the hackathon, because 6 working days remain. It is the source of truth for the build. `docs/build-sequence.md` holds the ordered steps and their requirements. Owner decisions are in §10.

---

## 1. Brief

Reanimator turns a business-critical Excel spreadsheet into owned, documented TypeScript code, and proves the generated code reproduces the spreadsheet: against the values Excel saved in the file, and across generated input scenarios checked against an independent engine (HyperFormula). It flags likely errors in the original spreadsheet. Delivered as a web app + REST API and as a Kiro Power (MCP server).

**Headline (exact):** "Turn your spreadsheet into owned, documented API code, with proof it matches Excel."
**Category:** Frankenstein. **Primary user:** developer handed a critical spreadsheet. **Secondary:** the spreadsheet's owner.

## 2. Evidence from Spike 01 (measured, 2026-11-20/21, see `spike/REPORT.md`)

- Top-40 Excel functions cover 98.36% of formula cells and 98.53% of files (617-file Enron Nuix corpus, 341 with formulas). All 40 are supported by HyperFormula.
- Engine equivalence on real files: 28.28% overall. Text functions 100%, SUM/IF/ROUND/PMT/PV 86–100%. Low overall rate attributed to array formulas, XNPV/XIRR and error propagation. **Open item:** match rate for no-function (pure arithmetic/reference) cells is not yet reported; it must be measured in Step 2 before codegen is built.

## 3. Scope

### Must (ships)

1. Upload `.xlsx` / `.xls` (≤ 10 MB), safely parsed (no macros executed, no external links followed).
2. Workbook model: sheets, values, formulas, cached values, defined names.
3. Dependency graph; inferred inputs (non-formula cells referenced by formulas) and outputs (formula cells nothing else references); user may override.
4. TypeScript code generation for: arithmetic, comparison and concatenation operators; cell/range/cross-sheet/named references; and the **ship-tier** functions from `spike/REPORT.md`. Cells outside the supported set are listed as "not reproduced" with the reason, never silently skipped.
5. Proof: (a) cached-value check — generated code vs values Excel saved, per output cell; (b) scenario check — fast-check generates input scenarios within each input's inferred domain and compares generated code vs HyperFormula; seed recorded.
6. Health report: three detectors — `HARDCODED_CONSTANT`, `ODD_ONE_OUT`, `DIV_BY_ZERO_RISK`. Wording: "flagged a likely error" + rule name.
7. Downloads: zip containing generated `model.ts`, `model.test.ts` (encodes the proof scenarios), `README.md`, `proof.json`, `health.json`.
8. REST API with OpenAPI (Swagger UI at `/docs`), error envelope, request IDs, health endpoints.
9. Kiro Power: MCP server exposing `reanimate_analyze`, `reanimate_generate`, `reanimate_prove` over the same domain code; steering file describing how Kiro should use them.
10. Single-page frontend: upload → confirm inputs/outputs → results (proof + health) → download.

### Should (if time)

- `SHORT_RANGE` and `EMPTY_REF` detectors. Stretch-tier functions. Macro detection (list VBA modules, no execution).

### Deferred (stated as "not in this version")

- LibreOffice cross-check (spike Task E), public corpus-results page, accounts, persistence beyond 24 h, VBA conversion, LAMBDA/dynamic arrays/array formulas, `.xlsb`, non-TypeScript targets.

### Wording rules

As in `.kiro/steering/product.md`. Additionally: every coverage claim shows its denominator ("reproduced 412 of 430 output cells").

## 4. Architecture

**Shape:** one Fastify modular monolith, stateless, synchronous request processing for files ≤ 10 MB. No database in this version (ADR-0001). Results are returned in the response and cached in memory by file hash for 24 h so the download endpoint works.

```
src/
  app.ts                configureApp(): single bootstrap (used by main.ts and tests)
  main.ts
  config/env.ts         zod-validated env
  http/                 routes (HTTP only), schemas, error mapping
  domain/               PURE: no fs, no fastify, no network
    workbook/           Workbook model types + builder from SheetJS output
    formula/            tokenizer, parser → AST, R1C1 normaliser
    graph/              dependency graph, input/output inference, topological order
    codegen/            AST → TypeScript emitter, function library (runtime helpers)
    prove/              cached-value check, scenario generation, comparison (from spike compare.ts)
    detect/             detectors
    report/             proof + health report builders
  adapters/
    sheetjs/            file bytes → Workbook model (only module importing xlsx)
    hyperformula/       Workbook model + inputs → values (only module importing hyperformula)
    store/              in-memory TTL cache keyed by file hash
  power/                MCP server for the Kiro Power (stdio), calls domain + adapters
web/                    single-page frontend (Vite + vanilla TS or React), served as static by Fastify
```

**Invariants**

1. `src/domain/` imports nothing outside `src/domain/`.
2. Generated code has zero runtime dependencies (helpers are emitted inline into `model.ts`).
3. Same file bytes + same overrides + same seed → byte-identical generated code and proof.
4. A cell is reported "reproduced" only if its cached-value check matched; scenario-check failures are reported per cell with the counterexample.
5. No uploaded content is written to disk or logs. Logs carry file hash, sizes and counts only.

**Generated code shape**

```ts
// Generated by Reanimator v0.1.0 from <sha256>. Do not edit; regenerate instead.
export interface Inputs {
  inputs_B2: number;
  inputs_B3: number; /* ... named from labels where found */
}
export interface Outputs {
  calc_D10: number; /* ... */
}
export function compute(i: Inputs): Outputs {
  /* topologically ordered assignments */
}
```

Excel semantics to honour in the runtime helpers: blank = 0 in arithmetic and "" in text; error values as a tagged type that propagates; ROUND half away from zero; booleans coerce in arithmetic; dates as serial numbers (1900 system, leap-year bug).

## 5. API contract (v1)

All errors: `{ "error": { "code", "message", "details", "requestId" } }`. All JSON. `X-Request-Id` on every response.

| Method | Path                          | Purpose                                                                                                                                             | Success               | Errors                                                                                                              |
| ------ | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health/live`                | process up                                                                                                                                          | 200 `{status:"ok"}`   | —                                                                                                                   |
| GET    | `/health/ready`               | ready to serve                                                                                                                                      | 200                   | 503                                                                                                                 |
| POST   | `/v1/analyses`                | multipart upload (`file`); parses, builds graph, infers I/O                                                                                         | 201 `Analysis`        | 400 `FILE_MISSING`, 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE_TYPE`, 422 `WORKBOOK_UNREADABLE`, 422 `NO_FORMULAS` |
| GET    | `/v1/analyses/{id}`           | fetch analysis                                                                                                                                      | 200 `Analysis`        | 404 `ANALYSIS_NOT_FOUND`                                                                                            |
| POST   | `/v1/analyses/{id}/reanimate` | body `{ inputs?: string[], outputs?: string[], scenarios?: number (≤ 2000, default 500), seed?: number }`; generates code, runs proof and detectors | 200 `Result`          | 404, 400 `INVALID_CELL_REF`, 422 `NOTHING_TO_GENERATE`                                                              |
| GET    | `/v1/analyses/{id}/download`  | zip of generated package                                                                                                                            | 200 `application/zip` | 404, 409 `NOT_REANIMATED`                                                                                           |
| GET    | `/docs`                       | Swagger UI                                                                                                                                          | 200                   | —                                                                                                                   |

`id` = sha256 of file bytes (idempotent: same upload → same id).

`Analysis` = `{ id, fileName, sheets: [{name, cells, formulaCells}], formulaCells, functions: [{name, cells, supported}], inputs: CellRef[], outputs: CellRef[], unsupported: [{cell, reason}], expiresAt }`
`Result` = `{ id, generated: { files: string[], linesOfCode }, proof: { cachedCheck: {checked, matched, mismatches: [...]}, scenarioCheck: {scenarios, seed, cellsChecked, cellsAgreed, counterexamples: [...]}, reproduced: {cells, of} }, health: { findings: [{rule, cell, message}] }, notReproduced: [{cell, reason}] }`

Rate limit: 20 uploads / 10 min / IP. Body limit 10 MB. CORS allowlist from env.

## 6. Test plan

| Layer               | What                                                                                                                                                                                                           | IDs                                            |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Unit                | tokenizer, parser, R1C1, each runtime helper (Excel semantics), each detector, comparison                                                                                                                      | `TC-<AREA>-NN`                                 |
| Property            | parse→print round-trip; codegen vs HyperFormula on random inputs for every supported function; determinism of codegen; comparison tolerance                                                                    | `PROP-<AREA>-NN` (numRuns ≥ 500, seed printed) |
| Golden              | 5 fixture workbooks built in tests with SheetJS (no corpus files): pricing model, loan schedule, payroll, a sheet with planted errors, a sheet with unsupported functions. Expected outputs committed as JSON. | `GOLD-NN`                                      |
| Integration         | routes via `configureApp()` + inject: upload → analysis → reanimate → download                                                                                                                                 | `TC-API-NN`                                    |
| Flow                | full journey on each golden workbook through public endpoints                                                                                                                                                  | `FLOW-01..05`                                  |
| Corpus (non-gating) | `npm run corpus` runs the pipeline over local Enron files and writes `docs/evidence/corpus-run.md` (counts only)                                                                                               | `CORPUS-01`                                    |
| Live                | smoke against deployed URL                                                                                                                                                                                     | `E2E-01`                                       |

## 7. Definition of Done (per step)

Requirements in the step's spec pass with named tests that failed first; full gate green (`format:check, lint, typecheck, test, build`); OpenAPI regenerated if routes changed; no corpus content or personal data anywhere; Report delivered; `/audit-step NN` written for steps 4, 5 and 8 (the security- and correctness-critical ones); committed; pushed by owner.

## 8. Hosting and operations

Render Free web service (Node), build `npm ci && npm run build`, start `node dist/main.js`. Keep-alive: GitHub Actions cron hitting `/health/live` every 10 min during judging. CI: GitHub Actions running the full gate on push. No secrets required in this version.

## 9. Demo plan (3-minute video, built in Step 10)

1. Problem (20 s). 2. Upload a realistic pricing workbook (golden fixture) (20 s). 3. Inputs/outputs inferred (15 s). 4. Reanimate: generated code + "reproduced 47 of 47 output cells; 500 scenarios agreed" (30 s). 5. Health: "flagged a likely error: hard-coded 0.15 in D12 while neighbours reference B4" (25 s). 6. Download, run `model.test.ts` green (20 s). 7. Same flow from inside Kiro via the Power (30 s). 8. Corpus evidence + how Kiro built it: specs, steering, hooks, property tests (20 s).

## 10. Decisions (dated)

| Date       | Decision                                                                                                                                                                                                                                         | Owner                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| 2026-12-03 | One-liner for the website, API description and README: "Turn the spreadsheet your business runs on into working software, and see that the numbers still match." Supersedes the headline in `.kiro/steering/product.md` (left unedited by rule). | Collins                       |
| 2026-11-30 | Supported function set for codegen: SUM, IF, ROUND, AVERAGE, SUMIF, COUNTIF, ABS, MIN, MAX, AND, PMT, PV, LEFT, RIGHT, LEN, FIND, VLOOKUP, EDATE (18 functions; COUNTIF added 2026-11-30 for GOLD-03 support)                                    | Collins                       |
| 2026-11-27 | Compressed planning set (this doc) replaces separate Stage 2–9 documents for the hackathon                                                                                                                                                       | Collins (approved 2026-11-28) |
| 2026-11-27 | No database in v1; in-memory 24 h cache (ADR-0001)                                                                                                                                                                                               | Collins (approved 2026-11-28) |
| 2026-11-27 | LibreOffice cross-check, public corpus page, async jobs deferred                                                                                                                                                                                 | Collins (approved 2026-11-28) |
| 2026-11-27 | Per-step spec requirements written by tech lead; Kiro generates design + tasks and executes in one prompt, except Steps 4 and 5 where design is reviewed first                                                                                   | Collins (approved 2026-11-28) |
| 2026-11-21 | Spike closed with GO on narrowed function set                                                                                                                                                                                                    | Collins                       |
