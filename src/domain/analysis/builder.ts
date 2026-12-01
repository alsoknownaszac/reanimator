/**
 * Build Analysis from workbook
 */
import type { Workbook } from '../workbook/types.js';
import type { Graph, Analysis as GraphAnalysis } from '../graph/types.js';
import type {
  Analysis,
  CellRef,
  SheetInfo,
  FunctionUsage,
  UnsupportedCell,
} from '../../adapters/store/types.js';

const SUPPORTED_FUNCTIONS = new Set([
  'SUM',
  'IF',
  'ROUND',
  'AVERAGE',
  'SUMIF',
  'COUNTIF',
  'ABS',
  'MIN',
  'MAX',
  'AND',
  'PMT',
  'PV',
  'LEFT',
  'RIGHT',
  'LEN',
  'FIND',
  'VLOOKUP',
  'EDATE',
]);

export function buildAnalysis(
  id: string,
  fileName: string,
  workbook: Workbook,
  graph: Graph,
  analysis: GraphAnalysis,
): Analysis {
  // Build sheets info
  const sheets: SheetInfo[] = [];
  for (const [name, sheet] of workbook.sheets.entries()) {
    const formulaCells = Array.from(sheet.cells.values()).filter((c) => c.formula).length;
    sheets.push({
      name,
      cells: sheet.cells.size,
      formulaCells,
    });
  }

  // Count function usage
  const functionCounts = new Map<string, number>();
  for (const [, sheet] of workbook.sheets.entries()) {
    for (const cell of sheet.cells.values()) {
      if (cell.formula) {
        // Extract function names from formula (simple regex)
        const matches = cell.formula.match(/\b([A-Z][A-Z0-9_]*)\s*\(/g);
        if (matches) {
          for (const match of matches) {
            const fnName = match.replace(/\s*\($/, '').toUpperCase();
            functionCounts.set(fnName, (functionCounts.get(fnName) || 0) + 1);
          }
        }
      }
    }
  }

  const functions: FunctionUsage[] = Array.from(functionCounts.entries())
    .map(([name, cells]) => ({
      name,
      cells,
      supported: SUPPORTED_FUNCTIONS.has(name),
    }))
    .sort((a, b) => b.cells - a.cells);

  // Build inputs
  const inputs: CellRef[] = analysis.inputs.map((input) => ({
    cell: input.address,
    type: input.domain,
  }));

  // Build outputs
  const outputs: CellRef[] = analysis.outputs.map((output) => ({
    cell: output.address,
  }));

  // Build unsupported list
  const unsupported: UnsupportedCell[] = analysis.unsupportedFormulas.map((cell) => ({
    cell: cell.address,
    reason: cell.reason.message || cell.reason.code,
  }));

  // Expiry: 24h from now
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  return {
    id,
    fileName,
    sheets,
    formulaCells: workbook.formulaCellCount,
    functions,
    inputs,
    outputs,
    unsupported,
    expiresAt,
  };
}
