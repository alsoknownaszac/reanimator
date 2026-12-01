/**
 * Scenario-based proof: generate random inputs, compare generated code vs oracle
 */
import fc from 'fast-check';
import type { Workbook } from '../workbook/types.js';
import type { Analysis } from '../graph/types.js';
import type { CodegenIR } from '../codegen/types.js';
import { createOracle } from '../../adapters/hyperformula/runner.js';
import { loadModuleExports } from './load.js';
import { compareValues } from './compare.js';

export interface ScenarioResult {
  seed: number;
  scenarios: number; // Total scenarios run
  cellsChecked: number; // Total cell evaluations (scenarios × supported formulas)
  cellsAgreed: number; // Cell evaluations that matched
  counterexamples: Counterexample[]; // Up to 10
}

export interface Counterexample {
  inputs: Record<string, unknown>; // Input identifier → value
  disagreement: {
    cell: string; // First disagreeing cell address
    ours: unknown;
    oracle: unknown;
  };
}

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
 * @returns ScenarioResult with agreement metrics and counterexamples
 */
export function checkScenarios(
  workbook: Workbook,
  analysis: Analysis,
  ir: CodegenIR,
  source: string,
  numScenarios: number = 500,
  seed: number = 20261130,
): ScenarioResult {
  if (numScenarios === 0) {
    throw new Error('numScenarios must be > 0');
  }

  // Cap at 2000
  const cappedScenarios = Math.min(numScenarios, 2000);

  // Create oracle
  const oracle = createOracle(workbook, analysis, ir);

  // Build input generators
  const inputArb = buildInputGenerators(ir, workbook);

  // Track results
  let cellsChecked = 0;
  let cellsAgreed = 0;
  const counterexamples: Counterexample[] = [];

  // Run scenarios
  fc.assert(
    fc.property(inputArb, (inputs) => {
      try {
        // Execute our generated code - need computeAll for all intermediate cells
        // runGenerated only calls compute() which returns outputs only
        // We need to call computeAll() directly
        const mod = loadModuleExports(source);
        if (typeof mod.computeAll !== 'function') {
          throw new Error('Generated module must export computeAll function');
        }

        const computeAll = mod.computeAll as (
          i: Record<string, unknown>,
        ) => Record<string, unknown>;
        const ourOutputs = computeAll(inputs);

        // Execute oracle
        const oracleRaw = oracle.evaluate(inputs);

        // Map oracle results (by address) to identifiers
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

        // If scenario disagreed and we have room, record counterexample
        if (!scenarioAgreed && counterexamples.length < 10 && firstDisagreement) {
          counterexamples.push({
            inputs,
            disagreement: firstDisagreement,
          });
        }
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
      }
    }),
    { numRuns: cappedScenarios, seed, endOnFailure: false },
  );

  return {
    seed,
    scenarios: cappedScenarios,
    cellsChecked,
    cellsAgreed,
    counterexamples,
  };
}

/**
 * Build fast-check generators for inputs based on observed values and domains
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
        const magnitude = Math.abs(obs) || 1;

        // Check if this looks like a rate (0..1 range)
        const isRate = obs >= 0 && obs <= 1;

        if (isRate) {
          // Rates: generate in 0..1
          gens[input.id] = fc.oneof(
            fc.constant(obs), // Observed value
            fc.constant(0),
            fc.constant(1),
            fc.double({ min: 0, max: 1, noNaN: true }),
          );
        } else {
          // General numbers: ±10× magnitude, including 0, negatives, 2-decimal amounts
          gens[input.id] = fc.oneof(
            fc.constant(obs), // Observed value
            fc.constant(0),
            fc.constant(-obs),
            fc.double({ min: -magnitude * 10, max: magnitude * 10, noNaN: true }),
            fc
              .integer({ min: Math.floor(-magnitude * 1000), max: Math.floor(magnitude * 1000) })
              .map((n) => n / 100), // 2-decimal amounts
          );
        }
        break;
      }

      case 'date': {
        const obs = typeof observedValue === 'number' ? observedValue : 44197; // 2021-01-01
        // Dates: within ±3650 days (10 years)
        gens[input.id] = fc.oneof(
          fc.constant(obs), // Observed value
          fc.integer({ min: Math.max(1, obs - 3650), max: obs + 3650 }),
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
