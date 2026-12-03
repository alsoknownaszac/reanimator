/**
 * Scenario-based proof: generate random inputs, compare generated code vs oracle
 */
import fc from 'fast-check';
import type { Workbook } from '../workbook/types.js';
import type { Analysis } from '../graph/types.js';
import type { CodegenIR } from '../codegen/types.js';
import type { ScenarioResult, Counterexample, AgreeingScenario } from './types.js';
import { createOracle } from '../../adapters/hyperformula/runner.js';
import { loadModuleExports } from './load.js';
import { compareValues } from './compare.js';

/**
 * Run scenario-based proof
 *
 * Generates random input scenarios using fast-check, executes both our generated
 * code and HyperFormula oracle, and compares results.
 *
 * @param workbook Parsed workbook for oracle construction
 * @param analysis Graph analysis with inputs and supported formulas
 * @param ir CodegenIR for identifier mapping
 * @param source Generated TypeScript code
 * @param numScenarios Number of scenarios to generate (default 500, max 2000)
 * @param seed Random seed for reproducibility (default 20261130)
 * @param timings Optional timing object to populate
 * @param budgetMs Optional time budget in ms; stops early if exceeded
 * @returns ScenarioResult with agreement metrics and counterexamples
 */
export function checkScenarios(
  workbook: Workbook,
  analysis: Analysis,
  ir: CodegenIR,
  source: string,
  numScenarios: number = 500,
  seed: number = 20261130,
  timings?: { buildOracleMs: number; loadCodeMs: number; runMs: number },
  budgetMs?: number,
): ScenarioResult {
  if (numScenarios === 0) {
    throw new Error('numScenarios must be > 0');
  }

  // Cap at 2000
  const cappedScenarios = Math.min(numScenarios, 2000);

  // Create oracle ONCE
  const oracleStart = Date.now();
  const oracle = createOracle(workbook, analysis, ir);
  if (timings) timings.buildOracleMs = Date.now() - oracleStart;

  // Load generated code ONCE
  const loadStart = Date.now();
  const mod = loadModuleExports(source);
  if (typeof mod.computeAll !== 'function') {
    throw new Error('Generated module must export computeAll function');
  }
  const computeAll = mod.computeAll as (i: Record<string, unknown>) => Record<string, unknown>;
  if (timings) timings.loadCodeMs = Date.now() - loadStart;

  // Build input generators
  const inputArb = buildInputGenerators(ir, workbook);

  // Track results
  let cellsChecked = 0;
  let cellsAgreed = 0;
  let oracleUnavailable = 0;
  const counterexamples: Counterexample[] = [];
  const agreeingScenarios: AgreeingScenario[] = [];
  let scenariosRun = 0;
  let stoppedEarly: 'time_budget' | undefined;

  // Per-scenario timing (dev mode only)
  let totalOracleMs = 0;
  let totalGenCodeMs = 0;
  let totalCompareMs = 0;

  // Run scenarios with time budget
  const runStart = Date.now();
  fc.assert(
    fc.property(inputArb, (inputs) => {
      // Check time budget before each scenario
      if (budgetMs !== undefined && Date.now() - runStart >= budgetMs && scenariosRun > 0) {
        // Stop early - we've hit the budget
        stoppedEarly = 'time_budget';
        return; // Skip this scenario
      }

      try {
        // Execute our generated code (computeAll returns all intermediate cells)
        const genStart = Date.now();
        const ourOutputs = computeAll(inputs);
        totalGenCodeMs += Date.now() - genStart;

        // Execute oracle
        const oracleStart = Date.now();
        const oracleRaw = oracle.evaluate(inputs);
        totalOracleMs += Date.now() - oracleStart;

        // Map oracle results (by address) to identifiers
        const compareStart = Date.now();
        const oracleOutputs: Record<string, unknown> = {};
        for (const stmt of ir.statements) {
          const oracleValue = oracleRaw[stmt.ref];
          oracleOutputs[stmt.id] = oracleValue;
        }

        // Compare every supported formula cell
        let scenarioAgreed = true;
        let firstDisagreement: { cell: string; ours: unknown; oracle: unknown } | null = null;

        for (const stmt of ir.statements) {
          const ours = ourOutputs[stmt.id];
          const oracleVal = oracleOutputs[stmt.id];

          cellsChecked++;

          // Check if oracle value is unavailable:
          // - #ERROR! means HyperFormula parse failure
          // - #NAME? means function not supported by HyperFormula (e.g. AVERAGEIFS)
          const isOracleUnavailable =
            typeof oracleVal === 'object' &&
            oracleVal !== null &&
            'error' in oracleVal &&
            (oracleVal.error === '#ERROR!' || oracleVal.error === '#NAME?');

          if (isOracleUnavailable) {
            // Oracle unavailable - don't count as agree or disagree
            oracleUnavailable++;
          } else {
            const result = compareValues(oracleVal, ours);
            if (result.match === 'MATCH') {
              cellsAgreed++;
            } else {
              if (scenarioAgreed) {
                // Record first disagreement in this scenario
                firstDisagreement = {
                  cell: stmt.ref,
                  ours,
                  oracle: oracleVal,
                };
                scenarioAgreed = false;
              }
            }
          }
        }
        totalCompareMs += Date.now() - compareStart;

        // If scenario disagreed and we have room, record counterexample
        if (!scenarioAgreed && counterexamples.length < 10 && firstDisagreement) {
          counterexamples.push({
            inputs,
            disagreement: firstDisagreement,
          });
        }

        // If scenario agreed and we have room, record agreeing scenario
        if (scenarioAgreed && agreeingScenarios.length < 20) {
          // Collect only output cell values (not intermediate cells)
          const outputs: Record<string, unknown> = {};
          for (const output of ir.outputs) {
            outputs[output.id] = oracleOutputs[output.id];
          }
          agreeingScenarios.push({
            inputs,
            outputs,
          });
        }

        scenariosRun++;
      } catch (err) {
        // Execution error - count all cells as disagreed
        cellsChecked += ir.statements.length;

        if (counterexamples.length < 10) {
          counterexamples.push({
            inputs,
            disagreement: {
              cell: 'EXECUTION_ERROR',
              ours: err instanceof Error ? err.message : String(err),
              oracle: 'N/A',
            },
          });
        }
        scenariosRun++;
      }
    }),
    { numRuns: cappedScenarios, seed, endOnFailure: false },
  );
  if (timings) timings.runMs = Date.now() - runStart;

  // Clean up HyperFormula instance to free memory
  oracle.destroy();

  // Calculate per-scenario timing (for logging, not serialized)
  const perScenarioMs =
    scenariosRun > 0
      ? {
          oracle: totalOracleMs / scenariosRun,
          genCode: totalGenCodeMs / scenariosRun,
          compare: totalCompareMs / scenariosRun,
        }
      : undefined;

  // Log in dev mode
  if (process.env.NODE_ENV === 'development' && perScenarioMs) {
    console.log('\nPer-scenario timing:', JSON.stringify(perScenarioMs, null, 2));
  }

  return {
    seed,
    scenarios: scenariosRun,
    scenariosRequested: cappedScenarios,
    ...(stoppedEarly ? { stoppedEarly } : {}),
    cellsChecked,
    cellsAgreed,
    oracleUnavailable,
    counterexamples,
    agreeingScenarios,
  };
}

/**
 * Build fast-check generators for inputs based on observed values and domains
 *
 * REALISTIC VARIATION RULES:
 * - Numbers: keep sign, magnitude roughly ×0.5 to ×1.5, integers stay integers (≥1 if original ≥1)
 * - Zero: stays in small range around 0 (integers: -5..5; decimals: -1..1)
 * - Rates (0 ≤ v ≤ 1): stay in 0..1 range with same decimal precision
 * - Dates: ±2 years (±730 days)
 * - Booleans: flip
 * - Text: pick from values found in same column of workbook, else keep original
 */
function buildInputGenerators(
  ir: CodegenIR,
  workbook: Workbook,
): fc.Arbitrary<Record<string, unknown>> {
  const gens: Record<string, fc.Arbitrary<unknown>> = {};

  // Build text value pools per column per sheet
  const textPools = buildTextPools(workbook);

  for (const input of ir.inputs) {
    // Get the cell to check value
    const cell = getCellByAddress(workbook, input.ref);
    const observedValue = cell?.value;

    // Infer domain from observed value
    const domain = inferDomain(observedValue);

    switch (domain) {
      case 'number': {
        const obs = typeof observedValue === 'number' ? observedValue : 1;

        // Check if this looks like a rate (0 ≤ v ≤ 1)
        const isRate = obs >= 0 && obs <= 1;

        // Check if integer
        const isInteger = Number.isInteger(obs);

        if (isRate && !isInteger) {
          // Rates: 0..1, vary around observed value ±0.1 (10 percentage points)
          // This keeps rates realistic (e.g., 8% → 0-18%, not 58%) and avoids
          // floating point edge cases with extreme rate values
          const minRate = Math.max(0, obs - 0.1);
          const maxRate = Math.min(1, obs + 0.1);
          gens[input.id] = fc.oneof(
            fc.constant(obs), // Observed value most likely
            fc.constant(obs), // Weight observed more
            fc.double({ min: minRate, max: maxRate, noNaN: true }).map(
              (n) =>
                // Keep similar precision
                Math.round(n * 1_000_000) / 1_000_000,
            ),
          );
        } else if (obs === 0) {
          // Zero: small range around 0, keeping integer status
          if (isInteger) {
            gens[input.id] = fc.oneof(
              fc.constant(0),
              fc.constant(0), // Weight 0 more heavily
              fc.integer({ min: -5, max: 5 }),
            );
          } else {
            gens[input.id] = fc.oneof(
              fc.constant(0),
              fc.constant(0),
              fc
                .integer({ min: -100, max: 100 })
                .map((n) => n / 100)
                .filter((x) => x === 0 || Math.abs(x) >= 1e-9),
            );
          }
        } else {
          // Non-zero number: vary ×0.5 to ×1.5, keep sign and integer status
          const absObs = Math.abs(obs);
          const sign = obs > 0 ? 1 : -1;

          // For integers ≥1, keep result ≥1
          const minPositive = isInteger && obs >= 1 ? 1 : 0;

          if (isInteger) {
            const minMag = Math.max(minPositive, Math.floor(absObs * 0.5));
            const maxMag = Math.ceil(absObs * 1.5);
            gens[input.id] = fc.oneof(
              fc.constant(obs), // Observed value
              fc.constant(obs), // Weight observed
              fc.integer({ min: minMag, max: maxMag }).map((n) => n * sign),
            );
          } else {
            const minMag = absObs * 0.5;
            const maxMag = absObs * 1.5;
            gens[input.id] = fc.oneof(
              fc.constant(obs), // Observed value
              fc.constant(obs), // Weight observed
              fc.double({ min: minMag, max: maxMag, noNaN: true }).map(
                (n) =>
                  // Keep 2 decimal places for money-like values
                  Math.round(n * sign * 100) / 100,
              ),
            );
          }
        }
        break;
      }

      case 'date': {
        const obs = typeof observedValue === 'number' ? observedValue : 44197; // 2021-01-01
        // Dates: ±2 years (730 days), minimum of 1
        // Whole days: a date with a time of day (e.g. 45292.5) still gives integer bounds
        const minDate = Math.max(1, Math.floor(obs - 730));
        const maxDate = Math.ceil(obs + 730);
        gens[input.id] = fc.oneof(
          fc.constant(obs), // Observed value most likely
          fc.constant(obs),
          fc.integer({ min: minDate, max: maxDate }),
        );
        break;
      }

      case 'text': {
        const obs = typeof observedValue === 'string' ? observedValue : '';

        // Get text pool from same column
        const parts = input.ref.split('!');
        const sheetName = parts[0] || '';
        const cellRef = parts[1] || '';
        const colMatch = cellRef.match(/^([A-Z]+)/);
        const col = colMatch ? colMatch[1] : '';

        const poolKey = `${sheetName}!${col}`;
        const pool = textPools.get(poolKey) || [obs];

        // Pick from pool values
        if (pool.length <= 1) {
          gens[input.id] = fc.constant(obs);
        } else {
          gens[input.id] = fc.oneof(
            fc.constant(obs), // Observed value most likely
            fc.constantFrom(...pool),
          );
        }
        break;
      }

      case 'boolean': {
        // Booleans: can flip
        gens[input.id] = fc.boolean();
        break;
      }

      default: {
        // Fallback: use observed value
        gens[input.id] = fc.constant(observedValue ?? null);
      }
    }
  }

  return fc.record(gens);
}

/**
 * Build pools of text values per column per sheet
 */
function buildTextPools(workbook: Workbook): Map<string, string[]> {
  const pools = new Map<string, string[]>();

  for (const [sheetName, sheet] of workbook.sheets) {
    for (const [cellRef, cell] of sheet.cells) {
      if (typeof cell.value === 'string' && cell.value.trim() !== '') {
        const colMatch = cellRef.match(/^([A-Z]+)/);
        if (colMatch) {
          const col = colMatch[1]!;
          const key = `${sheetName}!${col}`;
          const pool = pools.get(key) || [];
          if (!pool.includes(cell.value)) {
            pool.push(cell.value);
          }
          pools.set(key, pool);
        }
      }
    }
  }

  return pools;
}

/**
 * Infer input domain from observed value (simplified version without numberFormat)
 */
function inferDomain(value: unknown): 'number' | 'date' | 'text' | 'boolean' {
  if (typeof value === 'number') {
    // Heuristic: if value > 40000, likely a date serial (Excel dates start ~1900)
    if (value > 40000 && value < 60000) {
      return 'date';
    }

    return 'number';
  }

  if (typeof value === 'string') return 'text';
  if (typeof value === 'boolean') return 'boolean';

  return 'number'; // Default fallback
}

/**
 * Get cell by address from workbook
 */
function getCellByAddress(workbook: Workbook, address: string) {
  const parts = address.split('!');
  if (parts.length !== 2) return null;

  const sheetName = parts[0]!;
  const cellRef = parts[1]!;
  const sheet = workbook.sheets.get(sheetName);
  if (!sheet) return null;

  return sheet.cells.get(cellRef) || null;
}
