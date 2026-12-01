/**
 * Proof engine types
 */

export interface ProofResult {
  reproduced: {
    cells: number; // Matched supported formula cells
    of: number; // Total formula cells in workbook
  };
  breakdown: {
    formulaCells: number; // Total formula cells
    supported: number; // Formulas we can compile
    unsupported: number; // Formulas with unsupported functions
    dependentOnUnsupported: number; // Supported formulas that depend on unsupported ones
    matched: number; // Supported formulas that matched cached value
    mismatched: number; // Supported formulas that didn't match
  };
  mismatches: MismatchDetail[]; // Sorted by sheet index, row, column
  versions: {
    reanimator: string;
    hyperformula: string;
  };
  scenario: ScenarioResult | null; // Null when scenarios: 0
  profiling?: {
    cachedMs: number;
    scenarioMs?: number;
    scenarioBuildOracleMs?: number;
    scenarioLoadCodeMs?: number;
    scenarioRunMs?: number;
  };
}

export interface MismatchDetail {
  cell: string; // Address like "Sheet1!A1"
  formula: string;
  ours: unknown;
  cached: unknown;
}

export interface ScenarioResult {
  seed: number;
  scenarios: number; // Total scenarios run
  scenariosRequested: number; // Originally requested
  stoppedEarly?: 'time_budget'; // Reason if stopped before requested count
  cellsChecked: number; // Total cell evaluations (scenarios × supported formulas)
  cellsAgreed: number; // Cell evaluations that matched
  oracleUnavailable: number; // Cell evaluations where oracle returned non-Excel error
  counterexamples: Counterexample[]; // Up to 10
  agreeingScenarios: AgreeingScenario[]; // Up to 20
}

export interface AgreeingScenario {
  inputs: Record<string, unknown>; // Input identifier → value
  outputs: Record<string, unknown>; // Output identifier → expected value
}

export interface Counterexample {
  inputs: Record<string, unknown>; // Input identifier → value
  disagreement: {
    cell: string; // First disagreeing cell address
    ours: unknown;
    oracle: unknown;
  };
}
