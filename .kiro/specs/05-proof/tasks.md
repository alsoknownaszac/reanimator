# Step 05 Tasks — Proof Engine

**Status:** Draft for review 2026-11-30  
**Estimated effort:** 5 hours total  
**Implementation order:** 3 commits (a→b→c)

## Group A: Core comparison and sandbox (1.5h)

### A1: Comparison logic (30min)

- [ ] Create `src/domain/prove/compare.ts`
  - [ ] Port `compareValues` from `spike/lib/compare.ts`
  - [ ] Update signature: `compareValues(a: unknown, b: unknown): CompareResult`
  - [ ] Handle RuntimeValue format: `{ error: '#...' }` and `{ value: '#...' }`
  - [ ] Return `{ match: 'MATCH' | 'mismatch', reason?: string }`
  - [ ] Keep all tolerance rules: relative 1e-9, absolute 1e-12, NaN===NaN, Infinity exact
  - [ ] Handle null/undefined (blank cells)
  - [ ] Handle errors, numbers, strings, booleans

### A2: Sandboxed execution (45min)

- [ ] Create `src/domain/prove/sandbox.ts`
  - [ ] Import `node:vm`
  - [ ] `executeGenerated(source: string, inputs: Record<string, unknown>, options?: SandboxOptions): Record<string, unknown>`
  - [ ] Transpile TS → JS using esbuild (IIFE format)
  - [ ] Create isolated context with no Node.js globals
  - [ ] Enforce 5-second timeout
  - [ ] Extract and execute compute function
  - [ ] Wrap and re-throw execution errors with safe messages
- [ ] Create `src/domain/prove/types.ts`
  - [ ] `SandboxOptions` interface
  - [ ] `ProofOptions`, `ProofResult` interfaces
  - [ ] `CachedCheckResult`, `ScenarioCheckResult` interfaces
  - [ ] `Mismatch`, `CellError`, `Counterexample` interfaces
  - [ ] `CompareResult` type

### A3: Security tests (15min)

- [ ] Unit tests in `test/unit/prove/sandbox.test.ts`
  - [ ] TC-PROVE-SANDBOX: Basic execution succeeds
  - [ ] TC-PROVE-INJECT: Code with `process.exit(1)` fails safely (no process exit)
  - [ ] TC-PROVE-TIMEOUT: Infinite loop terminated after 5 seconds
  - [ ] TC-PROVE-NOGLOBALS: Attempted global access throws error

**Commit:** "Step 05a: comparison logic + sandboxed execution"

## Group B: Cached-value and scenario checks (2h)

### B1: Cached-value check (45min)

- [ ] Create `src/domain/prove/cached.ts`
  - [ ] `checkCachedValues(workbook, generatedSource, analysis): CachedCheckResult`
  - [ ] Build inputs from workbook's input cells (use analysis.inputs)
  - [ ] Execute generated code with `executeGenerated`
  - [ ] Compare all formula cells (not just outputs) against cached values
  - [ ] Use `compareValues` for each comparison
  - [ ] Record passed, failed, and execution errors
  - [ ] Handle sandbox execution errors gracefully

### B2: Scenario generation (45min)

- [ ] Create `src/domain/prove/scenarios.ts`
  - [ ] `checkScenarios(generatedSource, analysis, numScenarios, seed): ScenarioCheckResult`
  - [ ] `buildGenerators(analysis): fc.Arbitrary<Record<string, unknown>>`
    - [ ] Number domain: ±10× observed magnitude, including 0
    - [ ] Text domain: observed value + empty + random string
    - [ ] Boolean domain: true/false
    - [ ] Date domain: observed value + integer range 1-50000
  - [ ] Generate N scenarios with fast-check
  - [ ] Execute generated code for each scenario
  - [ ] Execute HyperFormula oracle (placeholder initially - see note below)
  - [ ] Compare outputs using `compareValues`
  - [ ] Record up to 10 counterexamples
  - [ ] Count passed/failed scenarios

**Note:** `executeOracle` needs to map analysis identifiers to HF cells. Consider creating `src/test-support/oracle-runner.ts` as a helper (can defer full implementation if time-constrained; stub with TODO and owner question).

### B3: Public API (15min)

- [ ] Create `src/domain/prove/index.ts`
  - [ ] `prove(workbook, generatedSource, analysis, options?): ProofResult`
  - [ ] Generate seed if not provided
  - [ ] Run cached-value check
  - [ ] Run scenario check
  - [ ] Count reproduced cells (R5.3: only cached-value matches)
  - [ ] Return complete ProofResult with timestamp
  - [ ] Export types and compareValues

### B4: Tests (15min)

- [ ] Unit tests in `test/unit/prove/`
  - [ ] TC-PROVE-01: Cached-value check with matching values
  - [ ] TC-PROVE-02: Cached-value check with mismatches
  - [ ] TC-PROVE-03: Cached-value check with execution error
  - [ ] TC-PROVE-04: Scenario check with all passing
  - [ ] TC-PROVE-05: Scenario check with counterexamples
  - [ ] TC-PROVE-06: Proof determinism (same seed → same result)
- [ ] Property test in `test/property/prove.property.test.ts`
  - [ ] PROP-PROVE-01: Deliberately mutated generated model caught by cached check

**Commit:** "Step 05b: cached-value check + scenario generation"

## Group C: Integration and corpus proof (1.5h)

### C1: GOLD integration (30min)

- [ ] Create `test/integration/prove-gold.test.ts`
  - [ ] Load each GOLD fixture (01-05)
  - [ ] Run proof engine on each
  - [ ] Verify reproduced counts > 90%
  - [ ] Verify scenario pass rates > 90%
  - [ ] Snapshot proof results for regression testing

### C2: Corpus proof script (45min)

- [ ] Create `scripts/corpus-proof.ts`
  - [ ] Read first 50 `.xls` files from `spike/data/nuix/`
  - [ ] For each file:
    - [ ] Parse workbook
    - [ ] Build graph and analysis
    - [ ] Compile and emit code
    - [ ] Run proof (100 scenarios per file)
    - [ ] Aggregate stats: files processed, cells reproduced, scenarios passed
  - [ ] Handle errors gracefully (skip files that fail)
  - [ ] Write results to `docs/evidence/corpus-proof.md`
  - [ ] Format: markdown with counts only (no PII, no file contents)
- [ ] Add to `package.json` scripts: `"corpus:proof": "tsx scripts/corpus-proof.ts"`
- [ ] Run script and commit generated evidence file

### C3: Final verification (15min)

- [ ] Run full gate: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
- [ ] Verify all TC-PROVE-* tests pass
- [ ] Verify PROP-PROVE-01 passes
- [ ] Verify corpus proof document generated
- [ ] Verify no regressions in existing tests

**Commit:** "Step 05c: GOLD proofs + corpus evidence"

## Testing checklist

### Unit tests (TC-PROVE-*)

- [ ] TC-PROVE-01: Cached-value check - all match
- [ ] TC-PROVE-02: Cached-value check - some mismatches
- [ ] TC-PROVE-03: Cached-value check - execution error
- [ ] TC-PROVE-04: Scenario check - all passing
- [ ] TC-PROVE-05: Scenario check - counterexamples recorded
- [ ] TC-PROVE-06: Deterministic proof (same seed)
- [ ] TC-PROVE-SANDBOX: Basic sandbox execution
- [ ] TC-PROVE-INJECT: Code injection prevented
- [ ] TC-PROVE-TIMEOUT: Timeout enforced
- [ ] TC-PROVE-NOGLOBALS: Global access denied

### Property tests

- [ ] PROP-PROVE-01: Mutated model detected by cached check

### Integration tests

- [ ] GOLD-01..05: Proof runs successfully on all fixtures
- [ ] Proof snapshots match expected format
- [ ] Reproduced counts reasonable (>90%)

### Evidence

- [ ] `docs/evidence/corpus-proof.md` generated
- [ ] Contains counts for ≥50 files
- [ ] No PII or corpus file contents

## Stop conditions

1. Requirement ambiguous or conflicts with docs → STOP, ask owner
2. Over 5 hours total → STOP, commit what passes, report
3. Test fails after one focused repair → STOP, commit what passes, report
4. `executeOracle` implementation too complex (>30min) → STOP, stub with TODO, report to owner

## Open questions for owner (from design)

1. **Oracle helper location**: Should `executeOracle` logic go in `src/test-support/oracle-runner.ts`? (Recommended: yes, keeps domain pure)
2. **Corpus proof in gate**: Should `npm run corpus:proof` be part of the full gate? (Recommended: no, too slow ~100s)
3. **Proof JSON schema**: Any specific requirements for proof.json structure for Step 06?
4. **Scenario reporting**: Should scenario failures appear as warnings in proof JSON? (Recommended: yes, include but don't affect reproduced count)

## Notes

- Port `compareValues` from spike but update signature and error handling
- Use `node:vm` for sandbox (not eval or Function)
- Timeout must be enforced at both transpilation and execution
- Reproduced count (R5.3): only cached-value matches, scenario results are advisory
- Corpus proof: 50 files minimum, full 616-file run deferred to Step 10
- If time is tight, stub `executeOracle` with TODO and owner question

**Implementation starts after owner/tech-lead review of this design.**
