/**
 * TC-GOLD-00 (P0): GOLD fixture validation
 * Parse each GOLD fixture and verify cached values match HyperFormula
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseWorkbook } from '../../src/adapters/sheetjs/parser.js';
import { HyperFormula } from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';

function validateFixture(name: string, excludeUnsupported: string[] = []) {
  const path = join(process.cwd(), 'demo', `${name}.xlsx`);
  const bytes = readFileSync(path);
  const workbook = parseWorkbook(bytes);

  // Build HyperFormula instance from all sheets
  const hfSheets: Record<string, Array<Array<any>>> = {};

  for (const [sheetName, sheet] of workbook.sheets) {
    const rows: Array<Array<any>> = [];
    const { startRow, startCol, endRow, endCol } = sheet.usedRange;

    for (let r = startRow; r <= endRow; r++) {
      const row: Array<any> = [];
      for (let c = startCol; c <= endCol; c++) {
        // Find cell at this position
        let cellValue: any = null;
        for (const [ref, cell] of sheet.cells) {
          if (cell.address.row === r && cell.address.col === c) {
            if (cell.formula) {
              cellValue = `=${cell.formula}`;
            } else {
              cellValue = cell.value;
            }
            break;
          }
        }
        row.push(cellValue);
      }
      rows.push(row);
    }

    hfSheets[sheetName] = rows;
  }

  const hf = HyperFormula.buildFromSheets(hfSheets, ORACLE_CONFIG);

  // Map sheet names to IDs
  const sheetIds: Record<string, number> = {};
  for (const sheetName of workbook.sheets.keys()) {
    const id = hf.getSheetId(sheetName);
    if (id !== undefined) {
      sheetIds[sheetName] = id;
    }
  }

  // Check all formula cells
  const mismatches: Array<{
    address: string;
    formula: string;
    expected: any;
    actual: any;
  }> = [];

  for (const [sheetName, sheet] of workbook.sheets) {
    const sheetId = sheetIds[sheetName];
    if (sheetId === undefined) continue;

    for (const [ref, cell] of sheet.cells) {
      if (!cell.formula) continue;

      // Skip unsupported formulas
      if (excludeUnsupported.some((pattern) => cell.formula!.includes(pattern))) {
        continue;
      }

      const expected = cell.cachedValue;
      const actual = hf.getCellValue({
        sheet: sheetId,
        col: cell.address.col - 1, // HyperFormula is 0-indexed
        row: cell.address.row - 1,
      });

      // Compare with tolerance
      let matches = false;
      if (typeof expected === 'number' && typeof actual === 'number') {
        const tolerance = Math.max(Math.abs(expected) * 1e-9, 1e-12);
        matches = Math.abs(expected - actual) <= tolerance;
      } else {
        matches = expected === actual;
      }

      if (!matches) {
        mismatches.push({
          address: cell.address.address,
          formula: cell.formula,
          expected,
          actual,
        });
      }
    }
  }

  return { workbook, mismatches };
}

describe('TC-GOLD-00 (P0): GOLD fixture validation', () => {
  it('GOLD-01-pricing should have all supported formulas matching cached values', () => {
    const { mismatches } = validateFixture('GOLD-01-pricing');

    if (mismatches.length > 0) {
      console.log('GOLD-01 mismatches:', mismatches);
    }

    expect(mismatches).toEqual([]);
  });

  it('GOLD-02-loan should have all supported formulas matching cached values', () => {
    const { mismatches } = validateFixture('GOLD-02-loan');

    if (mismatches.length > 0) {
      console.log('GOLD-02 mismatches:', mismatches);
    }

    expect(mismatches).toEqual([]);
  });

  it('GOLD-03-payroll should have all supported formulas matching cached values', () => {
    const { mismatches } = validateFixture('GOLD-03-payroll');

    if (mismatches.length > 0) {
      console.log('GOLD-03 mismatches:', mismatches);
    }

    expect(mismatches).toEqual([]);
  });

  it('GOLD-04-errors should have all supported formulas matching cached values', () => {
    const { mismatches } = validateFixture('GOLD-04-errors');

    if (mismatches.length > 0) {
      console.log('GOLD-04 mismatches:', mismatches);
    }

    expect(mismatches).toEqual([]);
  });

  it('GOLD-05-unsupported should have supported formulas matching (excluding XIRR, NOW, B2)', () => {
    const { mismatches } = validateFixture('GOLD-05-unsupported', ['XIRR', 'NOW', 'B2']);

    if (mismatches.length > 0) {
      console.log('GOLD-05 mismatches:', mismatches);
    }

    expect(mismatches).toEqual([]);
  });

  it('GOLD-07-schedule should have all P3 formulas matching cached values', () => {
    // Exclude IFS and CONCAT which HyperFormula doesn't support
    const { mismatches } = validateFixture('GOLD-07-schedule', ['IFS', 'CONCAT']);

    if (mismatches.length > 0) {
      console.log('GOLD-07 mismatches:', mismatches);
    }

    expect(mismatches).toEqual([]);
  });
});
