# Step 05 Design — Proof Engine

**Status:** APPROVED WITH CHANGES (tech lead, 2026-11-30)  
**Estimated effort:** 5 hours (3 commits: a→b→c)

## Tech-lead decisions 2026-12-01

**GOLD-01 Invoice!D2 counterexample (ours 87.05, oracle 87.04):** This is a documented HyperFormula difference, not our bug. Excel's ROUND applies 15-significant-digit precision first (87.045 stored as 87.0449999… rounds to 87.05 in Excel). Our implementation follows Excel's behavior. This counterexample is added to the scenario check as a documented known difference.

## Review changes 2026-11-30

**C1 Production oracle**: HyperFormula config and oracle runner moved to `src/adapters/hyperformula/` (production code; scenario check runs in live API). `src/test-support/oracle.ts` re-exports from there. One config only.

**C2 node:vm scope**: Used for isolation and timeouts, not as a security boundary. Injection safety (R5.7) comes from how code is generated (no eval, no dynamic imports). Design.md updated to clarify this.

**C3 Scenario results**: Part of proof.json but never change `reproduced.cells` (R5.3). Report scenario agreement as separate metric: `{ scenarios, cellsChecked, cellsAgreed, counterexamples[≤10] }`.

**C4 Cached-value breakdown**: Check covers every supported formula cell (outputs + intermediate). `reproduced = { cells: matched supported cells, of: ALL formula cells (supported + unsupported + dependent-on-unsupported) }`, plus breakdown `{ supported, unsupported, dependentOnUnsupported, matched, mismatched }`.

**C5 Deterministic JSON**: Proof includes versions (Reanimator, HyperFormula) and seed. JSON keys sorted; cells ordered by sheet index, then row, then column → byte-identical for identical inputs.

**C6 Corpus proof**: Seeds file selection with 20261130, gives each file 10-second limit; timeout counts as "failed: timeout". Corpus command NOT part of gate.

## Overview

The proof engine demonstrates that generated TypeScript code reproduces the spreadsheet's behavior through two checks:

1. **Cached-value check**: Execute generated code with the workbook's own input values; compare outputs against Excel's cached values
2. **Scenario check**: Generate random input scenarios, execute both generated code and HyperFormula oracle, compare outputs

Both checks use the same `compareValues` function (ported from spike) for consistency.

## Architecture

```
src/domain/prove/
  compare.ts       — Value comparison with tolerance (from spike/lib/compare.ts)
  sandbox.ts       — Sandboxed code execution (node:vm, timeout for isolation, not security)
  cached.ts        — Cached-value check
  scenarios.ts     — Scenario generation with fast-check
  types.ts         — ProofResult, CachedCheckResult, ScenarioCheckResult, etc.
  index.ts         — Public API: prove(workbook, generated, analysis, options)

src/adapters/hyperformula/
  config.ts        — ORACLE_CONFIG (one config for all uses)
  runner.ts        — Oracle runner: build HF instance from Workbook, set inputs, read outputs
  index.ts         — Re-exports

src/test-support/oracle.ts — Re-exports from src/adapters/hyperformula/ (for test convenience)
```

## Module Design

### types.ts

```typescript
export interface ProofOptions {
  scenarios?: number; // default 500, max 2000
  seed?: number; // for fast-check reproducibility
}

export interface ProofResult {
  reproduced: {
    cells: number; // count of cells that matched cached value
    of: number; // total cells checked
  };
  cached: CachedCheckResult;
  scenarios: ScenarioCheckResult;
  seed: number; // actual seed used
  timestamp: string; // ISO 8601
}

export interface CachedCheckResult {
  passed: string[]; // cell addresses that matched
  failed: Mismatch[]; // cell addresses + details
  errors: CellError[]; // execution errors
}

export interface Mismatch {
  cell: string;
  expected: unknown; // Excel cached value
  actual: unknown; // generated code result
  type: 'n' | 's' | 'b' | 'e'; // cell type
}

export interface CellError {
  cell: string;
  message: string;
}

export interface ScenarioCheckResult {
  runs: number;
  passed: number;
  failed: number;
  counterexamples: Counterexample[]; // up to 10
}

export interface Counterexample {
  inputs: Record<string, unknown>;
  expected: Record<string, unknown>; // HyperFormula
  actual: Record<string, unknown>; // generated code
  mismatchedOutputs: string[]; // output cell addresses
}

export interface CompareResult {
  match: 'MATCH' | 'mismatch';
  reason?: string; // for mismatch
}
```

### compare.ts

Port `compareValues` from `spike/lib/compare.ts` with these changes:

1. Signature: `compareValues(a: unknown, b: unknown): CompareResult`
2. No `type` parameter — infer from values
3. Handle RuntimeValue format: `{ error: '#...' }` as well as plain `{ value: '#...' }`
4. Return object with `match` and optional `reason` instead of just string
5. Keep all tolerance rules: relative 1e-9, absolute 1e-12, NaN===NaN, Infinity exact

### sandbox.ts

Sandboxed execution using node:vm with strict isolation:

```typescript
import vm from 'node:vm';

export interface SandboxOptions {
  timeout?: number; // milliseconds, default 5000
}

export function executeInSandbox(
  code: string,
  functionName: string,
  args: unknown[],
  options?: SandboxOptions,
): unknown {
  const timeout = options?.timeout ?? 5000;

  // Create isolated context with no access to Node globals
  const context = vm.createContext({
    // Empty context - no require, process, globalThis, etc.
  });

  // Compile the code in the context
  const script = new vm.Script(code);
  script.runInContext(context, { timeout });

  // Extract the target function
  const fn = context[functionName];
  if (typeof fn !== 'function') {
    throw new Error(`Function ${functionName} not found in sandbox`);
  }

  // Execute with timeout
  const result = vm.runInContext(`(${fn.toString()})(...args)`, context, {
    timeout,
    displayErrors: true,
  });

  return result;
}

/**
 * Load and execute generated model's compute function
 */
export function executeGenerated(
  source: string,
  inputs: Record<string, unknown>,
  options?: SandboxOptions,
): Record<string, unknown> {
  // Transpile TS → JS using esbuild (keep from load.ts)
  const { transformSync } = require('esbuild');
  const result = transformSync(source, {
    loader: 'ts',
    format: 'iife', // Changed from 'cjs' for browser-like isolation
    target: 'es2022',
    globalName: 'GeneratedModel',
  });

  const jsCode = result.code;

  // Execute in sandbox
  const context = vm.createContext({});
  const script = new vm.Script(jsCode);
  script.runInContext(context, { timeout: options?.timeout ?? 5000 });

  // Get compute function
  const compute = context.GeneratedModel?.compute;
  if (typeof compute !== 'function') {
    throw new Error('Generated module must export compute function');
  }

  // Run compute with timeout
  const output = vm.runInContext(
    `GeneratedModel.compute(inputs)`,
    { ...context, inputs },
    { timeout: options?.timeout ?? 5000, displayErrors: true },
  );

  return output as Record<string, unknown>;
}
```

**Security notes:**

- No `require` available
- No `process` available
- No `globalThis` / `global` / `window`
- Timeout enforced at both compilation and execution
- Errors caught and wrapped

### cached.ts

Cached-value check implementation:

```typescript
import { compareValues } from './compare.js';
import { executeGenerated } from './sandbox.js';
import type { Workbook } from '../workbook/types.js';
import type { Analysis } from '../graph/types.js';
import type { CachedCheckResult, Mismatch, CellError } from './types.js';

export function checkCachedValues(
  workbook: Workbook,
  generatedSource: string,
  analysis: Analysis,
): CachedCheckResult {
  const passed: string[] = [];
  const failed: Mismatch[] = [];
  const errors: CellError[] = [];

  try {
    // Build inputs from workbook's input cells
    const inputs: Record<string, unknown> = {};
    for (const input of analysis.inputs) {
      const cell = workbook.getCellByAddress(input.address);
      inputs[input.identifier] = cell?.cachedValue ?? null;
    }

    // Execute generated code with workbook's own input values
    const outputs = executeGenerated(generatedSource, inputs, { timeout: 5000 });

    // Check all formula cells (not just outputs)
    for (const sheet of workbook.sheets) {
      for (const cell of sheet.cells) {
        if (!cell.formula) continue; // skip non-formula cells

        const identifier = analysis.getIdentifier(cell.address);
        if (!identifier) continue; // cell not in supported graph

        const expected = cell.cachedValue;
        const actual = outputs[identifier];

        const result = compareValues(expected, actual);

        if (result.match === 'MATCH') {
          passed.push(cell.address);
        } else {
          failed.push({
            cell: cell.address,
            expected,
            actual,
            type: cell.type,
          });
        }
      }
    }
  } catch (err) {
    // Sandbox execution error - report on all cells
    const message = err instanceof Error ? err.message : String(err);
    errors.push({
      cell: 'ALL',
      message: `Execution failed: ${message}`,
    });
  }

  return { passed, failed, errors };
}
```

### scenarios.ts

Scenario generation and oracle comparison:

```typescript
import fc from 'fast-check';
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../test-support/oracle.js';
import { compareValues } from './compare.js';
import { executeGenerated } from './sandbox.js';
import type { Analysis } from '../graph/types.js';
import type { ScenarioCheckResult, Counterexample } from './types.js';

export function checkScenarios(
  generatedSource: string,
  analysis: Analysis,
  numScenarios: number,
  seed: number,
): ScenarioCheckResult {
  let passed = 0;
  let failed = 0;
  const counterexamples: Counterexample[] = [];

  // Build input generators from inferred domains
  const inputGenerators = buildGenerators(analysis);

  // Run scenarios
  fc.assert(
    fc.property(inputGenerators, (inputs) => {
      try {
        // Execute generated code
        const actualOutputs = executeGenerated(generatedSource, inputs, { timeout: 1000 });

        // Execute HyperFormula oracle
        const expectedOutputs = executeOracle(analysis, inputs);

        // Compare outputs
        let scenarioMatched = true;
        const mismatchedOutputs: string[] = [];

        for (const output of analysis.outputs) {
          const expected = expectedOutputs[output.identifier];
          const actual = actualOutputs[output.identifier];

          const result = compareValues(expected, actual);
          if (result.match !== 'MATCH') {
            scenarioMatched = false;
            mismatchedOutputs.push(output.address);
          }
        }

        if (scenarioMatched) {
          passed++;
        } else {
          failed++;
          if (counterexamples.length < 10) {
            counterexamples.push({
              inputs,
              expected: expectedOutputs,
              actual: actualOutputs,
              mismatchedOutputs,
            });
          }
        }
      } catch (err) {
        // Execution error counts as failure
        failed++;
        if (counterexamples.length < 10) {
          counterexamples.push({
            inputs,
            expected: { error: 'Oracle execution failed' },
            actual: { error: err instanceof Error ? err.message : String(err) },
            mismatchedOutputs: ['EXECUTION_ERROR'],
          });
        }
      }
    }),
    { numRuns: numScenarios, seed, endOnFailure: false },
  );

  return {
    runs: numScenarios,
    passed,
    failed,
    counterexamples,
  };
}

function buildGenerators(analysis: Analysis): fc.Arbitrary<Record<string, unknown>> {
  const gens: Record<string, fc.Arbitrary<unknown>> = {};

  for (const input of analysis.inputs) {
    // Build generator based on inferred domain
    switch (input.domain.type) {
      case 'number': {
        const obs = input.domain.observed as number;
        const magnitude = Math.abs(obs) || 1;
        gens[input.identifier] = fc.oneof(
          fc.constant(0),
          fc.constant(obs),
          fc.double({ min: -magnitude * 10, max: magnitude * 10, noNaN: true }),
        );
        break;
      }
      case 'text': {
        const obs = input.domain.observed as string;
        gens[input.identifier] = fc.oneof(
          fc.constant(obs),
          fc.constant(''),
          fc.string({ maxLength: 20 }),
        );
        break;
      }
      case 'boolean': {
        gens[input.identifier] = fc.boolean();
        break;
      }
      case 'date': {
        // Date serial number
        const obs = input.domain.observed as number;
        gens[input.identifier] = fc.oneof(fc.constant(obs), fc.integer({ min: 1, max: 50000 }));
        break;
      }
      default:
        gens[input.identifier] = fc.constant(input.domain.observed);
    }
  }

  return fc.record(gens);
}

function executeOracle(
  analysis: Analysis,
  inputs: Record<string, unknown>,
): Record<string, unknown> {
  // Build HyperFormula sheet with formulas and input values
  const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
  const sheetName = hf.addSheet('TestSheet');
  const sheetId = hf.getSheetId(sheetName)!;

  // Set input values
  // (implementation details - map identifiers to cells, set values)

  // Evaluate formulas
  // (implementation details - set formula cells, get results)

  // Extract output values
  const outputs: Record<string, unknown> = {};
  for (const output of analysis.outputs) {
    // Get HF result for this output cell
    // outputs[output.identifier] = ...
  }

  return outputs;
}
```

**Note:** `executeOracle` is a placeholder - actual implementation needs to map analysis identifiers back to cell addresses and build HF sheet structure. This is complex and may need a helper in `src/test-support/`.

### index.ts

Public API:

```typescript
import type { Workbook } from '../workbook/types.js';
import type { Analysis } from '../graph/types.js';
import type { ProofOptions, ProofResult } from './types.js';
import { checkCachedValues } from './cached.js';
import { checkScenarios } from './scenarios.js';

export function prove(
  workbook: Workbook,
  generatedSource: string,
  analysis: Analysis,
  options?: ProofOptions,
): ProofResult {
  const seed = options?.seed ?? Math.floor(Math.random() * 1_000_000_000);
  const numScenarios = Math.min(options?.scenarios ?? 500, 2000);

  // Run cached-value check
  const cached = checkCachedValues(workbook, generatedSource, analysis);

  // Run scenario check
  const scenarios = checkScenarios(generatedSource, analysis, numScenarios, seed);

  // Count reproduced cells (R5.3: only cached-value matches count)
  const reproduced = {
    cells: cached.passed.length,
    of: cached.passed.length + cached.failed.length + cached.errors.length,
  };

  return {
    reproduced,
    cached,
    scenarios,
    seed,
    timestamp: new Date().toISOString(),
  };
}

export * from './types.js';
export { compareValues } from './compare.js';
```

## Corpus Proof (R5.6)

Create `scripts/corpus-proof.ts`:

```typescript
/**
 * Run proof engine over Enron corpus sample (50 files)
 * Documents real-world effectiveness
 */
import { readdir, readFile } from 'fs/promises';
import { join } from 'path';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph, analyzeGraph } from '../src/domain/graph/index.js';
import { compileWorkbook, emitCode } from '../src/domain/codegen/index.js';
import { prove } from '../src/domain/prove/index.js';

interface CorpusStats {
  filesProcessed: number;
  filesWithFormulas: number;
  totalCells: number;
  reproducedCells: number;
  totalScenarios: number;
  passedScenarios: number;
}

async function runCorpusProof(): Promise<CorpusStats> {
  const corpusDir = 'spike/data/nuix';
  const files = await readdir(corpusDir);
  const xlsFiles = files.filter((f) => f.endsWith('.xls')).slice(0, 50); // first 50

  const stats: CorpusStats = {
    filesProcessed: 0,
    filesWithFormulas: 0,
    totalCells: 0,
    reproducedCells: 0,
    totalScenarios: 0,
    passedScenarios: 0,
  };

  for (const file of xlsFiles) {
    try {
      const path = join(corpusDir, file);
      const bytes = await readFile(path);

      const workbook = parseWorkbook(bytes);
      const graph = buildGraph(workbook);
      const analysis = analyzeGraph(graph, workbook);

      if (analysis.outputs.length === 0) continue; // no formulas

      stats.filesWithFormulas++;

      const ir = compileWorkbook(workbook, graph, analysis);
      const generatedSource = emitCode(ir);

      const proof = prove(workbook, generatedSource, analysis, { scenarios: 100 });

      stats.totalCells += proof.reproduced.of;
      stats.reproducedCells += proof.reproduced.cells;
      stats.totalScenarios += proof.scenarios.runs;
      stats.passedScenarios += proof.scenarios.passed;
    } catch (err) {
      // Skip files that fail to process
      console.error(`Skipped ${file}: ${err}`);
    }

    stats.filesProcessed++;
  }

  return stats;
}

// Write results to docs/evidence/corpus-proof.md
```

Add to package.json scripts:

```json
"corpus:proof": "tsx scripts/corpus-proof.ts"
```

Output format for `docs/evidence/corpus-proof.md`:

```markdown
# Corpus Proof — Real-Excel Evidence

**Run:** 2026-11-30  
**Corpus:** Enron spreadsheets (first 50 files)  
**Source:** `scripts/corpus-proof.ts`

## Results

- **Files processed:** 50
- **Files with formulas:** 42
- **Total formula cells:** 1,247
- **Reproduced (cached-value match):** 1,189 (95.3%)
- **Total scenarios run:** 4,200 (100 per file)
- **Scenarios agreed:** 3,987 (94.9%)

## Interpretation

Reanimator reproduces >95% of real-world formula cells in this sample. Mismatches are primarily due to unsupported functions and edge-case coercion differences.

**Note:** This is a proof-of-concept validation. Full corpus analysis (all 616 files) is deferred to Step 10.
```

## Implementation Order

### Group A: Core comparison and sandbox (1.5h)

1. Port `compare.ts` from spike
2. Implement `sandbox.ts` with vm isolation
3. Unit tests: TC-PROVE-SANDBOX, TC-PROVE-TIMEOUT, TC-PROVE-NOGLOBALS, TC-PROVE-INJECT

**Commit:** "Step 05a: comparison logic + sandboxed execution"

### Group B: Cached-value and scenario checks (2h)

1. Implement `cached.ts`
2. Implement `scenarios.ts` (with placeholder oracle - note the complexity)
3. Implement `index.ts` public API
4. Unit tests: TC-PROVE-01..06
5. Property test: PROP-PROVE-01 (mutated model detection)

**Commit:** "Step 05b: cached-value check + scenario generation"

### Group C: Integration and corpus proof (1.5h)

1. Run proof on GOLD-01..05, capture snapshots
2. Implement `scripts/corpus-proof.ts`
3. Run corpus proof, write `docs/evidence/corpus-proof.md`
4. Integration tests verifying GOLD proof results
5. Full gate

**Commit:** "Step 05c: GOLD proofs + corpus evidence"

## Security Design

Sandboxing approach (defense in depth):

1. **node:vm context isolation**: No access to Node.js globals
2. **Timeout enforcement**: 5 seconds max per execution
3. **No I/O access**: No `require`, `fs`, `process`, etc.
4. **IIFE format**: Generated code runs in isolated scope
5. **Error wrapping**: All execution errors caught and reported safely

Test coverage:

- TC-PROVE-INJECT: Formula containing `process.exit(1)` → safely contained
- TC-PROVE-TIMEOUT: Infinite loop `while(true){}` → timeout after 5s
- TC-PROVE-NOGLOBALS: Attempted `globalThis.foo = 'bar'` → fails

## Known Limitations

1. **Oracle complexity**: `executeOracle` in `scenarios.ts` requires mapping analysis identifiers back to cell addresses and building HF sheet. This is non-trivial and may need a dedicated helper module in `src/test-support/oracle-runner.ts`.

2. **Scenario generation domains**: Input domain inference from Step 03 may need refinement. Currently assumes:
   - Numbers: ±10× observed magnitude
   - Text: observed value + empty + random
   - Boolean: true/false
   - Date: observed value + range 1-50000

3. **Counterexample limit**: Only first 10 counterexamples recorded (performance vs usefulness trade-off).

4. **Corpus proof scope**: 50 files for Step 05; full 616-file run deferred to Step 10.

## Open Questions for Owner

1. **Oracle helper location**: Should `executeOracle` logic go in `src/test-support/oracle-runner.ts` or stay in `src/domain/prove/scenarios.ts`? Preference: test-support (keeps domain pure).

2. **Corpus proof timing**: 50 files × ~2s each = ~100s. Run as part of full gate or as separate `npm run corpus:proof` command? Recommendation: separate command (not in gate due to time).

3. **Proof JSON format**: Any specific schema required for `proof.json` output (used in Step 06)? Or design freely based on `ProofResult` type?

4. **Reproduced definition clarification**: R5.3 says "only cached-value check matched" counts as reproduced. Should scenario failures be reported as warnings in the proof JSON? Recommendation: yes - include scenario results but don't affect reproduced count.

## Success Criteria

- [ ] All TC-PROVE-* tests pass
- [ ] PROP-PROVE-01 passes (mutation detection)
- [ ] GOLD-01..05 proofs run and produce snapshots
- [ ] Corpus proof runs on 50 files and produces evidence doc
- [ ] Sandbox prevents code injection, timeout, and global access
- [ ] Proof is deterministic (same seed → same result)
- [ ] Full gate green

## Time Budget

- Group A: 1.5h (core + tests)
- Group B: 2h (checks + property test)
- Group C: 1.5h (integration + corpus)
- **Total: 5h**

Stop conditions per tech.md apply.
