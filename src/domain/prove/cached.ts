/**
 * Cached-value proof: compare generated code outputs against Excel's cached values
 */
import type { Workbook } from '../workbook/types.js';
import type { CodegenIR } from '../codegen/types.js';
import { compareValues } from './compare.js';
import { transformSync } from 'esbuild';

export interface CachedCheckResult {
  checked: number; // Total cells checked
  matched: number; // Cells that matched
  mismatches: Mismatch[];
}

export interface Mismatch {
  cell: string; // Address like "Sheet1!A1"
  formula: string; // The formula
  ours: unknown; // Our computed value
  cached: unknown; // Excel's cached value
}

/**
 * Check generated code against workbook's cached values
 *
 * Runs computeAll() with the workbook's own input values and compares
 * every supported formula cell (statements in IR) with its cached value.
 *
 * @param workbook Parsed workbook with cached values
 * @param ir CodegenIR with identifiers for all cells
 * @param source Generated TypeScript code (must export computeAll)
 * @returns CachedCheckResult with match statistics and mismatches
 */
export function checkCached(workbook: Workbook, ir: CodegenIR, source: string): CachedCheckResult {
  const mismatches: Mismatch[] = [];
  let checked = 0;
  let matched = 0;

  try {
    // Build inputs from workbook's own input values
    const inputs: Record<string, unknown> = {};
    for (const input of ir.inputs) {
      const cell = getCellByAddress(workbook, input.ref);
      inputs[input.id] = cell?.value ?? null;
    }

    // Execute computeAll to get all supported formula cell values
    const allValues = runGeneratedComputeAll(source, inputs);

    // Check every statement (supported formula cell)
    for (const stmt of ir.statements) {
      const cell = getCellByAddress(workbook, stmt.ref);
      if (!cell) continue;

      const ours = allValues[stmt.id];
      const cached = cell.cachedValue;

      checked++;

      const result = compareValues(cached, ours);
      if (result.match === 'MATCH') {
        matched++;
      } else {
        mismatches.push({
          cell: stmt.ref,
          formula: cell.formula || '',
          ours,
          cached,
        });
      }
    }
  } catch (err) {
    // Execution error - all formulas are mismatches
    throw new Error(
      `Failed to execute generated code: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return {
    checked,
    matched,
    mismatches,
  };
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

/**
 * Run generated code's computeAll function
 */
function runGeneratedComputeAll(
  source: string,
  inputs: Record<string, unknown>,
): Record<string, unknown> {
  // Transpile TS → JS (CommonJS)
  const result = transformSync(source, {
    loader: 'ts',
    format: 'cjs',
    target: 'es2022',
  });

  const js = result.code;
  const mod: { exports: Record<string, unknown> } = { exports: {} };

  // Execute in Node context (not sandboxed - we trust our own generated code)
  const fn = new Function('module', 'exports', js);
  fn(mod, mod.exports);

  if (typeof mod.exports.computeAll !== 'function') {
    throw new Error('Generated module must export computeAll function');
  }

  return (mod.exports.computeAll as (i: Record<string, unknown>) => Record<string, unknown>)(
    inputs,
  );
}
