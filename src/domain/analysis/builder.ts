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
  ir?: {
    inputs: Array<{ id: string; ref: string; label?: string }>;
    outputs: Array<{ id: string; ref: string; label?: string }>;
  },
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

  // Build inputs - if IR is provided, use its IDs and labels
  const inputs: CellRef[] = [];
  if (ir) {
    for (const input of ir.inputs) {
      const parts = input.ref.split('!');
      const sheetName = parts[0] ?? '';
      const cellAddr = parts[1] ?? '';
      const sheet = workbook.sheets.get(sheetName);
      const cell = sheet?.cells.get(cellAddr);
      const value = cell?.value ?? null;

      const cellRef: CellRef = {
        id: input.id,
        cell: input.ref,
        value,
      };
      if (input.label) {
        cellRef.label = input.label;
      }
      inputs.push(cellRef);
    }
  } else {
    // Fallback: use analysis inputs without IR IDs
    for (const input of analysis.inputs) {
      inputs.push({
        cell: input.address,
        type: input.domain,
      });
    }
  }

  // Build outputs
  const outputs: CellRef[] = [];
  if (ir) {
    for (const output of ir.outputs) {
      const cellRef: CellRef = {
        id: output.id,
        cell: output.ref,
      };
      if (output.label) {
        cellRef.label = output.label;
      }
      outputs.push(cellRef);
    }
  } else {
    // Fallback: use analysis outputs without IR IDs
    for (const output of analysis.outputs) {
      outputs.push({
        cell: output.address,
      });
    }
  }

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
