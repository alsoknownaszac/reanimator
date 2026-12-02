/**
 * HyperFormula oracle runner for scenario testing
 */
import HyperFormula, { type CellValue } from 'hyperformula';
import { ORACLE_CONFIG } from './config.js';
import type { Workbook } from '../../domain/workbook/types.js';
import type { Analysis } from '../../domain/graph/types.js';
import type { CodegenIR } from '../../domain/codegen/types.js';

export interface Oracle {
  /**
   * Evaluate formulas with given input values
   * @param inputValues Map of input cell identifier → value
   * @returns Map of formula cell identifier → computed value
   */
  evaluate(inputValues: Record<string, unknown>): Record<string, unknown>;

  /**
   * Destroy the HyperFormula instance to free memory
   */
  destroy(): void;
}

/**
 * Create HyperFormula oracle from workbook
 *
 * Builds one HyperFormula instance with all sheets, formulas, and constants.
 * The instance is reused across scenarios for performance.
 *
 * @param workbook Parsed workbook
 * @param analysis Graph analysis with inputs and supported formulas
 * @param ir CodegenIR for identifier mapping
 * @returns Oracle that can evaluate formulas with different input values
 */
export function createOracle(workbook: Workbook, analysis: Analysis, ir: CodegenIR): Oracle {
  // Build HyperFormula instance
  // @ts-expect-error - buildEmpty exists but typings may be outdated
  const hf = HyperFormula.buildEmpty(ORACLE_CONFIG) as HyperFormula;

  // Map to track address → (sheetId, row, col)
  const addressToCoords = new Map<string, { sheetId: number; row: number; col: number }>();

  // Map to track input identifiers → address
  const inputIdToAddress = new Map<string, string>();
  for (const input of ir.inputs) {
    inputIdToAddress.set(input.id, input.ref);
  }

  // Build a set of statement refs we need to read (all supported formula cells)
  const stmtAddresses = new Set<string>();
  for (const stmt of ir.statements) {
    stmtAddresses.add(stmt.ref);
  }

  // Build a set of input refs we need to track (for coordinate lookup during updates)
  const inputAddresses = new Set<string>();
  for (const input of ir.inputs) {
    inputAddresses.add(input.ref);
  }

  // Add sheets and populate cells
  for (const [sheetName, sheet] of workbook.sheets) {
    const sheetIdResult = hf.addSheet(sheetName);

    const sheetId = hf.getSheetId(sheetName);
    if (sheetId === undefined || sheetId === null) {
      throw new Error(`Failed to get sheet ID for ${sheetName}`);
    }

    // Build 2D array for this sheet (sparse → dense)
    const maxRow = Math.max(...Array.from(sheet.cells.keys()).map((ref) => parseRef(ref).row), 0);
    const maxCol = Math.max(...Array.from(sheet.cells.keys()).map((ref) => parseRef(ref).col), 0);

    const data: (CellValue | null)[][] = [];
    for (let r = 0; r <= maxRow; r++) {
      data[r] = new Array(maxCol + 1).fill(null);
    }

    // Fill in cells
    for (const [cellRef, cell] of sheet.cells) {
      const { row, col } = parseRef(cellRef);
      const address = `${sheetName}!${cellRef}`;

      // Track coordinates for cells we need to read OR update
      // - stmtAddresses: formula cells we need to read results from
      // - inputAddresses: input cells we need to update with scenario values
      if (stmtAddresses.has(address) || inputAddresses.has(address)) {
        addressToCoords.set(address, { sheetId, row, col });
      }

      if (cell.formula) {
        // Formula cell - must be prefixed with =
        data[row]![col] = `=${cell.formula}`;
      } else {
        // Value cell - use cached value
        data[row]![col] = cell.value === undefined || cell.value === null ? null : cell.value;
      }
    }

    // Set sheet data
    hf.setSheetContent(sheetId, data);
  }

  // Store statements for use in evaluate
  const statements = ir.statements;

  return {
    evaluate(inputValues: Record<string, unknown>): Record<string, unknown> {
      // Build batch update array for all inputs
      const updates: Array<{ sheet: number; col: number; row: number; value: CellValue }> = [];

      for (const [inputId, value] of Object.entries(inputValues)) {
        const address = inputIdToAddress.get(inputId);
        if (!address) continue;

        const coords = addressToCoords.get(address);
        if (!coords) continue;

        // Convert value to HyperFormula format
        let hfValue: CellValue;
        if (value === null || value === undefined) {
          hfValue = null; // Blank
        } else if (typeof value === 'number') {
          hfValue = value;
        } else if (typeof value === 'boolean') {
          hfValue = value;
        } else if (typeof value === 'string') {
          // Text must be prefixed with = and quoted
          hfValue = `="${value.replace(/"/g, '""')}"`;
        } else {
          hfValue = null;
        }

        updates.push({
          sheet: coords.sheetId,
          col: coords.col,
          row: coords.row,
          value: hfValue,
        });
      }

      // Apply all updates in one batch
      if (updates.length > 0) {
        hf.batch(() => {
          for (const update of updates) {
            hf.setCellContents(
              { sheet: update.sheet, col: update.col, row: update.row },
              update.value,
            );
          }
        });
      }

      // Read all formula cell values (only statements, not inputs)
      const results: Record<string, unknown> = {};

      // For each supported formula, read its value
      for (const stmt of statements) {
        const coords = addressToCoords.get(stmt.ref);
        if (!coords) continue;

        const cellValue = hf.getCellValue({
          sheet: coords.sheetId,
          col: coords.col,
          row: coords.row,
        });

        // Convert HyperFormula value to our format
        let ourValue: unknown;
        if (cellValue === null || cellValue === undefined) {
          ourValue = null;
        } else if (typeof cellValue === 'object' && 'value' in cellValue) {
          // Error object from HyperFormula
          ourValue = { error: String(cellValue.value) };
        } else {
          ourValue = cellValue;
        }

        // Store by address (caller will map to identifier)
        results[stmt.ref] = ourValue;
      }

      return results;
    },

    destroy(): void {
      hf.destroy();
    },
  };
}

/**
 * Parse cell reference like "A1" into {row: 0, col: 0}
 */
function parseRef(ref: string): { row: number; col: number } {
  const match = ref.match(/^([A-Z]+)(\d+)$/);
  if (!match) {
    throw new Error(`Invalid cell reference: ${ref}`);
  }

  const colStr = match[1]!;
  const rowStr = match[2]!;

  // Convert column letters to number (A=0, B=1, ..., Z=25, AA=26, etc.)
  let col = 0;
  for (let i = 0; i < colStr.length; i++) {
    col = col * 26 + (colStr.charCodeAt(i) - 64);
  }
  col = col - 1; // HyperFormula is 0-indexed

  const row = parseInt(rowStr, 10) - 1; // HyperFormula is 0-indexed

  return { row, col };
}
