/**
 * Workbook complexity limits (Excel's documented limits + our policy)
 */
import type { Workbook } from './types.js';

export interface WorkbookLimits {
  maxFormulaLength: number; // Excel's limit: 8,192 characters
  maxNestingDepth: number; // Excel's limit: 64
  maxFormulaCells: number; // Policy limit (env-configurable)
  maxSheets: number; // Policy limit (env-configurable)
  maxFilledCells?: number; // Policy limit (env-configurable): cells with a value or formula
}

export interface LimitViolation {
  limit: 'FORMULA_LENGTH' | 'NESTING_DEPTH' | 'FORMULA_CELLS' | 'SHEETS' | 'FILLED_CELLS';
  message: string;
  value: number;
  max: number;
}

/**
 * Check workbook against limits. Returns the first violation found, or null if all pass.
 */
export function checkWorkbookLimits(
  workbook: Workbook,
  limits: WorkbookLimits,
): LimitViolation | null {
  // Check sheet count
  if (workbook.sheets.size > limits.maxSheets) {
    return {
      limit: 'SHEETS',
      message: `This workbook has ${workbook.sheets.size.toLocaleString()} sheets, exceeding the limit of ${limits.maxSheets.toLocaleString()}.`,
      value: workbook.sheets.size,
      max: limits.maxSheets,
    };
  }

  // Count filled cells (memory grows with these, not only with formulas)
  if (limits.maxFilledCells !== undefined) {
    let filled = 0;
    for (const sheet of workbook.sheets.values()) {
      for (const cell of sheet.cells.values()) {
        if (cell.formula || (cell.value !== null && cell.value !== '')) filled++;
      }
    }
    if (filled > limits.maxFilledCells) {
      return {
        limit: 'FILLED_CELLS',
        message: `This workbook has ${filled.toLocaleString('en-US')} filled cells; this server handles up to ${limits.maxFilledCells.toLocaleString('en-US')}.`,
        value: filled,
        max: limits.maxFilledCells,
      };
    }
  }

  // Count formula cells and check each formula
  let formulaCount = 0;

  for (const sheet of workbook.sheets.values()) {
    for (const cell of sheet.cells.values()) {
      if (cell.formula) {
        formulaCount++;

        // Check formula length (Excel's 8,192 character limit)
        if (cell.formula.length > limits.maxFormulaLength) {
          return {
            limit: 'FORMULA_LENGTH',
            message: `Cell ${cell.address} has a formula with ${cell.formula.length.toLocaleString()} characters, exceeding Excel's limit of ${limits.maxFormulaLength.toLocaleString()}.`,
            value: cell.formula.length,
            max: limits.maxFormulaLength,
          };
        }

        // Check nesting depth (Excel's 64-level limit)
        const depth = calculateNestingDepth(cell.formula);
        if (depth > limits.maxNestingDepth) {
          return {
            limit: 'NESTING_DEPTH',
            message: `Cell ${cell.address} has a formula with nesting depth ${depth.toLocaleString()}, exceeding Excel's limit of ${limits.maxNestingDepth.toLocaleString()}.`,
            value: depth,
            max: limits.maxNestingDepth,
          };
        }
      }
    }
  }

  // Check total formula cell count
  if (formulaCount > limits.maxFormulaCells) {
    return {
      limit: 'FORMULA_CELLS',
      message: `This workbook has ${formulaCount.toLocaleString()} formula cells, exceeding the limit of ${limits.maxFormulaCells.toLocaleString()}.`,
      value: formulaCount,
      max: limits.maxFormulaCells,
    };
  }

  return null;
}

/**
 * Calculate nesting depth of a formula by counting max parenthesis depth
 */
function calculateNestingDepth(formula: string): number {
  let maxDepth = 0;
  let currentDepth = 0;

  for (const char of formula) {
    if (char === '(') {
      currentDepth++;
      if (currentDepth > maxDepth) {
        maxDepth = currentDepth;
      }
    } else if (char === ')') {
      currentDepth--;
    }
  }

  return maxDepth;
}
