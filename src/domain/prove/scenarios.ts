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
 * Spec: for observed value v ≠ 0, pick from {0, ±integers up to 10·|v|,
 * ±2-decimal amounts up to 10·|v|, v itself}; for v = 0, pick from integers
 * −1000..1000 and 2-decimal amounts in the same range; for 0 ≤ v ≤ 1 (rates),
 * pick 0..1 with up to 6 decimals; for dates (date number format), integers
 * in [v−3650, v+3650] with a minimum of 1. Never produce |x| < 1e-9 other than 0,
 * or |x| > 1e12.
 */
function buildInputGenerators(
  ir: CodegenIR,
  workbook: Workbook,
): fc.Arbitrary<Record<string, unknown>> {
  const gens: Record<string, fc.Arbitrary<unknown>> = {};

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

        if (isRate) {
          // Rates: 0..1 with up to 6 decimals
          gens[input.id] = fc.oneof(
            fc.constant(obs), // Observed value
            fc.constant(0),
            fc.constant(1),
            fc
              .integer({ min: 0, max: 1_000_000 })
              .map((n) => n / 1_000_000)
              .filter((x) => x >= 0 && x <= 1),
          );
        } else if (obs === 0) {
          // v = 0: integers −1000..1000 and 2-decimal amounts
          gens[input.id] = fc.oneof(
            fc.constant(0),
            fc.integer({ min: -1000, max: 1000 }),
            fc
              .integer({ min: -100_000, max: 100_000 })
              .map((n) => n / 100)
              .filter((x) => x === 0 || Math.abs(x) >= 1e-9), // No tiny values except 0
          );
        } else {
          // v ≠ 0: {0, ±integers up to 10·|v|, ±2-decimal amounts up to 10·|v|, v itself}
          const absObs = Math.abs(obs);
          const maxMagnitude = Math.min(absObs * 10, 1e12); // Cap at 1e12

          gens[input.id] = fc.oneof(
            fc.constant(obs), // v itself
            fc.constant(0),
            fc.constant(-obs), // -v
            // ±integers up to 10·|v|
            fc.integer({ min: -Math.floor(maxMagnitude), max: Math.floor(maxMagnitude) }),
            // ±2-decimal amounts up to 10·|v|
            fc
              .integer({
                min: -Math.floor(maxMagnitude * 100),
                max: Math.floor(maxMagnitude * 100),
              })
              .map((n) => n / 100)
              .filter((x) => x === 0 || Math.abs(x) >= 1e-9), // No tiny values except 0
          );
        }
        break;
      }

      case 'date': {
        const obs = typeof observedValue === 'number' ? observedValue : 44197; // 2021-01-01
        // Dates: integers in [v−3650, v+3650] with minimum of 1
        const minDate = Math.max(1, obs - 3650);
        const maxDate = obs + 3650;
        gens[input.id] = fc.oneof(
          fc.constant(obs), // Observed value
          fc.integer({ min: minDate, max: maxDate }),
        );
        break;
      }

      case 'text': {
        const obs = typeof observedValue === 'string' ? observedValue : '';
        // Text: observed value, empty string, random short strings
        gens[input.id] = fc.oneof(fc.constant(obs), fc.constant(''), fc.string({ maxLength: 20 }));
        break;
      }

      case 'boolean': {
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
