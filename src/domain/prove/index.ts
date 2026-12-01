/**
 * Proof engine public API
 */
import type { Workbook } from '../workbook/types.js';
import type { Analysis } from '../graph/types.js';
import type { CodegenIR } from '../codegen/types.js';
import type { ProofResult, MismatchDetail, ScenarioResult } from './types.js';
import { checkCached } from './cached.js';
import { checkScenarios } from './scenarios.js';

/**
 * Prove that generated code reproduces the spreadsheet
 *
 * Runs cached-value check: compares generated code outputs (via computeAll)
 * against Excel's cached values for every supported formula cell.
 *
 * Optionally runs scenario check: generates random inputs, compares our code
 * against HyperFormula oracle across many scenarios.
 *
 * @param workbook Parsed workbook with cached values
 * @param analysis Graph analysis with supported/unsupported formulas
 * @param ir CodegenIR with identifiers
 * @param source Generated TypeScript source code
 * @param opts Optional: scenarios (default 500, max 2000, 0 to skip), seed (default 20261130), scenarioBudgetMs (default none, stops early if reached)
 * @returns ProofResult with reproducibility metrics and mismatches
 */
export function prove(
  workbook: Workbook,
  analysis: Analysis,
  ir: CodegenIR,
  source: string,
  opts?: { scenarios?: number; seed?: number; scenarioBudgetMs?: number },
): ProofResult {
  const enableProfiling = process.env.NODE_ENV === 'development';
  const profiling: {
    cachedMs: number;
    scenarioMs?: number;
    scenarioBuildOracleMs?: number;
    scenarioLoadCodeMs?: number;
    scenarioRunMs?: number;
  } = { cachedMs: 0 };

  // Run cached-value check
  const cachedStart = Date.now();
  const cached = checkCached(workbook, ir, source);
  profiling.cachedMs = Date.now() - cachedStart;

  // Calculate breakdown
  const formulaCells = workbook.formulaCellCount;
  const supported = analysis.supportedFormulas.length;

  // Separate unsupported into truly unsupported vs dependent-on-unsupported
  const dependentOnUnsupported = analysis.unsupportedFormulas.filter(
    (f) => f.reason.code === 'DEPENDS_ON_UNSUPPORTED',
  ).length;
  const unsupported = analysis.unsupportedFormulas.length - dependentOnUnsupported;

  const matched = cached.matched;
  const mismatched = cached.mismatches.length;

  // Sort mismatches by sheet index, row, column
  const sortedMismatches = sortMismatches(cached.mismatches, workbook);

  // Get versions
  const hfVersion = '3.5.0'; // HyperFormula version (from package.json)
  const reanimatorVersion = ir.metadata.version;

  // Run scenario check if requested
  let scenarioResult: ScenarioResult | null = null;
  const numScenarios = opts?.scenarios ?? 500;
  const seed = opts?.seed ?? 20261130;
  const scenarioBudgetMs = opts?.scenarioBudgetMs;

  if (numScenarios > 0) {
    const scenarioStart = Date.now();
    const scenarioTimings = { buildOracleMs: 0, loadCodeMs: 0, runMs: 0 };
    scenarioResult = checkScenarios(
      workbook,
      analysis,
      ir,
      source,
      numScenarios,
      seed,
      scenarioTimings,
      scenarioBudgetMs,
    );
    profiling.scenarioMs = Date.now() - scenarioStart;
    profiling.scenarioBuildOracleMs = scenarioTimings.buildOracleMs;
    profiling.scenarioLoadCodeMs = scenarioTimings.loadCodeMs;
    profiling.scenarioRunMs = scenarioTimings.runMs;
  }

  return {
    reproduced: {
      cells: matched,
      of: formulaCells,
    },
    breakdown: {
      formulaCells,
      supported,
      unsupported,
      dependentOnUnsupported,
      matched,
      mismatched,
    },
    mismatches: sortedMismatches,
    versions: {
      reanimator: reanimatorVersion,
      hyperformula: hfVersion,
    },
    scenario: scenarioResult,
    ...(enableProfiling ? { profiling } : {}),
  };
}

/**
 * Sort mismatches by sheet index (order in workbook), then row, then column
 */
function sortMismatches(
  mismatches: Array<{ cell: string; formula: string; ours: unknown; cached: unknown }>,
  workbook: Workbook,
): MismatchDetail[] {
  // Build sheet index map
  const sheetOrder = new Map<string, number>();
  let index = 0;
  for (const sheetName of workbook.sheets.keys()) {
    sheetOrder.set(sheetName, index++);
  }

  return mismatches
    .map((m) => ({
      cell: m.cell,
      formula: m.formula,
      ours: m.ours,
      cached: m.cached,
    }))
    .sort((a, b) => {
      const aParts = a.cell.split('!');
      const bParts = b.cell.split('!');
      if (aParts.length !== 2 || bParts.length !== 2) return 0;

      const aSheet = aParts[0]!;
      const aRef = aParts[1]!;
      const bSheet = bParts[0]!;
      const bRef = bParts[1]!;

      // Compare sheet order
      const aIdx = sheetOrder.get(aSheet) ?? 999;
      const bIdx = sheetOrder.get(bSheet) ?? 999;
      if (aIdx !== bIdx) return aIdx - bIdx;

      // Parse cell references
      const aMatch = aRef.match(/^([A-Z]+)(\d+)$/);
      const bMatch = bRef.match(/^([A-Z]+)(\d+)$/);
      if (!aMatch || !bMatch) return 0;

      const aRow = parseInt(aMatch[2]!, 10);
      const bRow = parseInt(bMatch[2]!, 10);
      if (aRow !== bRow) return aRow - bRow;

      // Compare columns
      const aCol = columnToNumber(aMatch[1]!);
      const bCol = columnToNumber(bMatch[1]!);
      return aCol - bCol;
    });
}

/**
 * Convert column letter to number (A=1, B=2, ..., Z=26, AA=27, etc.)
 */
function columnToNumber(col: string): number {
  let num = 0;
  for (let i = 0; i < col.length; i++) {
    num = num * 26 + (col.charCodeAt(i) - 64);
  }
  return num;
}

export * from './types.js';
export { checkCached } from './cached.js';
export { compareValues } from './compare.js';
