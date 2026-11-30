# Step 05 Requirements — Proof Engine

**Status:** Extracted from docs/build-sequence.md 2026-11-30  
**Source:** Owner-approved Step 05 requirements  
**Estimated effort:** 5 hours

## Deliverable

The proof: demonstrates that generated TypeScript code reproduces the spreadsheet's behavior.

## Requirements

### R5.1 Cached-value check

THE SYSTEM SHALL execute the generated `compute` with the workbook's own input values and compare every output and intermediate cell to Excel's cached value using `compareValues` (spike `compare.ts`, ported to `src/domain/prove/`).

### R5.2 Scenario check

THE SYSTEM SHALL generate N scenarios (default 500, max 2,000) with fast-check from each input's inferred domain (numbers within ±10× the observed magnitude, including 0 and negatives; text from observed values; booleans), run generated code and HyperFormula on each, and compare outputs; record seed, scenarios run, and up to 10 counterexamples (inputs + both outputs).

### R5.3 Reproduced definition

A cell SHALL be reported "reproduced" only if its cached-value check matched. The summary SHALL state `reproduced: { cells, of }`.

### R5.4 Sandboxed execution

THE SYSTEM SHALL run generated code in-process via a sandboxed function constructor over the emitted source with no access to `require`, `process`, `globalThis` or I/O, and a 5-second total time limit.

### R5.5 Reproducibility

THE proof SHALL be reproducible: same file + overrides + seed → identical proof JSON.

### R5.6 Real-Excel proof (corpus evidence)

THE SYSTEM SHALL run proof over at least 50 Enron corpus files and document results in `docs/evidence/corpus-proof.md` with counts only: files processed, outputs reproduced of total, scenarios agreed. No PII or corpus file contents SHALL appear in the documentation.

**Rationale:** Demonstrates Reanimator works on real-world spreadsheets, not just hand-crafted test fixtures. This provides credible support for the headline claim.

**Scope:** Counts and aggregates only. Individual corpus file analysis (beyond the 50-file sample) is deferred to Step 10.

### R5.7 Code injection safety

THE SYSTEM SHALL refuse to execute generated code that attempts to access forbidden APIs. Test case TC-PROVE-INJECT SHALL verify that malicious formula content (e.g., attempting process.exit) is safely contained.

### R5.8 Execution isolation

THE SYSTEM SHALL enforce timeout and global access restrictions. Test cases TC-PROVE-TIMEOUT (infinite loop) and TC-PROVE-NOGLOBALS (attempted global access) SHALL verify isolation.

## Tests

- TC-PROVE-01..06: Core proof scenarios
- PROP-PROVE-01: A deliberately mutated generated model is caught by the cached check
- GOLD-01..05 proof snapshots
- TC-PROVE-SANDBOX: Emitted code calling `process.exit` fails safely
- TC-PROVE-INJECT: Code injection attempt is safely contained
- TC-PROVE-TIMEOUT: Infinite loop is terminated
- TC-PROVE-NOGLOBALS: Attempted global access fails

## Success criteria

1. All tests pass
2. Generated code executes safely in sandbox
3. Cached-value check compares all cells
4. Scenario check generates and runs N scenarios
5. Proof JSON is deterministic
6. Corpus proof documented with ≥50 files
7. Full gate green
