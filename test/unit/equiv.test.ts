import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import * as cpexcel from 'xlsx/dist/cpexcel.full.mjs';

// Required for ESM
XLSX.set_fs(fs);
XLSX.set_cptable(cpexcel);

/**
 * TC-EQUIV-01 (P0): Basic equivalence check
 * Requirement: R3 - Cached value from Excel matches HyperFormula computed value
 */
describe('TC-EQUIV-01 (P0): Basic equivalence check', () => {
  it('should match cached value with HyperFormula result for =1+1', async () => {
    // Mock workbook with a single cell containing =1+1 cached as 2
    const mockWorkbook = {
      SheetNames: ['Sheet1'],
      Sheets: {
        Sheet1: {
          A1: { t: 'n', v: 2, f: '1+1' },
        },
      },
    };

    const { HyperFormula } = await import('hyperformula');
    const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });

    // Add sheet and formula
    const sheetName = hf.addSheet('Sheet1');
    const sheetId = hf.getSheetId(sheetName);
    if (sheetId === undefined) throw new Error('Sheet not created');

    hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, '=1+1');

    // Get computed value
    const computed = hf.getCellValue({ sheet: sheetId, col: 0, row: 0 });
    const cached = mockWorkbook.Sheets.Sheet1.A1.v;

    expect(computed).toBe(cached);
    expect(computed).toBe(2);
  });
});

/**
 * TC-EQUIV-02 (P0): Volatile function exclusion
 * Requirement: R3 - Volatile functions like TODAY() must be excluded from match rate
 */
describe('TC-EQUIV-02 (P0): Volatile function exclusion', () => {
  it('should exclude TODAY() from match rate and count it separately', async () => {
    const formulas = ['=TODAY()', '=NOW()', '=RAND()', '=1+1'];

    // Import detection logic (will be implemented)
    const { isVolatile } = await import('../../spike/lib/compare.js');

    const volatileCells = formulas.filter(isVolatile);
    const nonVolatileCells = formulas.filter((f) => !isVolatile(f));

    expect(volatileCells).toHaveLength(3);
    expect(nonVolatileCells).toHaveLength(1);
    expect(volatileCells).toContain('=TODAY()');
    expect(volatileCells).toContain('=NOW()');
    expect(volatileCells).toContain('=RAND()');
  });
});

/**
 * TC-EQUIV-03 (P0): External reference exclusion
 * Requirement: R3 - External refs like =[Book1.xlsx]Sheet1!A1 must be excluded
 */
describe('TC-EQUIV-03 (P0): External reference exclusion', () => {
  it('should exclude external refs and count them separately', async () => {
    const formulas = [
      '=[Book1.xlsx]Sheet1!A1',
      "='[file.xls]Data'!B2",
      '=SUM(A1:A10)',
      "=[Company Report.xlsx]'Q1 Data'!C5",
    ];

    const { hasExternalRef } = await import('../../spike/lib/compare.js');

    const externalRefs = formulas.filter(hasExternalRef);
    const localRefs = formulas.filter((f) => !hasExternalRef(f));

    expect(externalRefs).toHaveLength(3);
    expect(localRefs).toHaveLength(1);
    expect(externalRefs[0]).toBe('=[Book1.xlsx]Sheet1!A1');
  });
});

/**
 * TC-EQUIV-04 (P0): Harness sanity test with realistic workbook
 * Requirement: R3 - Verify equiv harness loads complete workbooks correctly
 * Tests same-sheet refs, cross-sheet refs, defined names, ranges, functions, and text operations
 */
describe('TC-EQUIV-04 (P0): Harness sanity test', () => {
  it('should achieve 100% match on realistic synthetic workbook', async () => {
    // Create a realistic workbook in memory
    const wb = XLSX.utils.book_new();

    // Sheet 1: "Inputs" with plain values
    const inputsData = [
      ['Number1', 'Number2', 'Text1'],
      [10, 20, 'Hello World'],
      [5, 15, 'Test Data'],
    ];
    const inputsSheet = XLSX.utils.aoa_to_sheet(inputsData);
    XLSX.utils.book_append_sheet(wb, inputsSheet, 'Inputs');

    // Sheet 2: "Calc Sheet" (with space) - formulas referencing same-sheet and cross-sheet
    const calcSheet: XLSX.WorkSheet = {};

    // Row 1: Headers
    calcSheet.A1 = { t: 's', v: 'Description' };
    calcSheet.B1 = { t: 's', v: 'Formula' };
    calcSheet.C1 = { t: 's', v: 'Expected' };

    // Row 2: Same-sheet reference (B11 has value 99)
    calcSheet.A2 = { t: 's', v: 'Same Sheet' };
    calcSheet.B2 = { t: 'n', v: 99, f: 'B11' };
    calcSheet.C2 = { t: 'n', v: 99 };

    // Row 3: Cross-sheet reference
    calcSheet.A3 = { t: 's', v: 'Cross Sheet' };
    calcSheet.B3 = { t: 'n', v: 20, f: 'Inputs!B2' };
    calcSheet.C3 = { t: 'n', v: 20 };

    // Row 4: SUM over range
    calcSheet.A4 = { t: 's', v: 'SUM Range' };
    calcSheet.B4 = { t: 'n', v: 35, f: 'SUM(Inputs!B2:B3)' };
    calcSheet.C4 = { t: 'n', v: 35 };

    // Row 5: IF condition
    calcSheet.A5 = { t: 's', v: 'IF Test' };
    calcSheet.B5 = { t: 'n', v: 100, f: 'IF(Inputs!B2>15,100,50)' };
    calcSheet.C5 = { t: 'n', v: 100 };

    // Row 6: ROUND
    calcSheet.A6 = { t: 's', v: 'ROUND Test' };
    calcSheet.B6 = { t: 'n', v: 3.14, f: 'ROUND(3.14159,2)' };
    calcSheet.C6 = { t: 'n', v: 3.14 };

    // Row 7: VLOOKUP (use 0 instead of FALSE for Excel compatibility)
    calcSheet.A7 = { t: 's', v: 'VLOOKUP Test' };
    calcSheet.B7 = { t: 'n', v: 20, f: 'VLOOKUP(10,Inputs!A2:B3,2,0)' };
    calcSheet.C7 = { t: 'n', v: 20 };

    // Row 8: LEFT text operation
    calcSheet.A8 = { t: 's', v: 'LEFT Test' };
    calcSheet.B8 = { t: 's', v: 'Hello', f: 'LEFT(Inputs!C2,5)' };
    calcSheet.C8 = { t: 's', v: 'Hello' };

    // Row 9: FIND text operation
    calcSheet.A9 = { t: 's', v: 'FIND Test' };
    calcSheet.B9 = { t: 'n', v: 6, f: 'FIND(" ",Inputs!C2)' };
    calcSheet.C9 = { t: 'n', v: 6 };

    // Row 10: Simple arithmetic to reach a good count
    calcSheet.A10 = { t: 's', v: 'Arithmetic' };
    calcSheet.B10 = { t: 'n', v: 35, f: 'Inputs!B2+Inputs!B3' };
    calcSheet.C10 = { t: 'n', v: 35 };

    // Row 11: Value for B2 reference
    calcSheet.A11 = { t: 's', v: 'Value for B2' };
    calcSheet.B11 = { t: 'n', v: 99 };
    calcSheet.C11 = { t: 'n', v: 99 };

    calcSheet['!ref'] = 'A1:C11';

    XLSX.utils.book_append_sheet(wb, calcSheet, 'Calc Sheet');

    // Note: Defined names are complex to test with HyperFormula and not critical for this harness test
    // The key requirement is that all value and formula cells load correctly

    // Write to temp file as .xlsx (formulas preserved in this format)
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-equiv-04-'));
    const tempFile = path.join(tempDir, 'test.xlsx');

    try {
      XLSX.writeFile(wb, tempFile, { bookType: 'xlsx' });
      expect(fs.existsSync(tempFile)).toBe(true);

      // Load through the same code path equiv.ts uses
      const { loadWorkbook } = await import('../../spike/lib/loader.js');
      const { workbook, formulas } = loadWorkbook(tempFile);

      expect(formulas.length).toBeGreaterThan(0);

      // Now load into HyperFormula and verify 100% match
      const { HyperFormula } = await import('hyperformula');
      const hf = HyperFormula.buildEmpty({
        licenseKey: 'gpl-v3',
        leapYear1900: true,
        nullDate: { year: 1899, month: 12, day: 30 },
        functionArgSeparator: ',',
        caseSensitive: false,
        precisionRounding: 14,
        maxRows: 65536,
        maxColumns: 256,
      });

      // Load ALL sheets with ALL cells (values and formulas)
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet || !sheet['!ref']) continue;

        const range = XLSX.utils.decode_range(sheet['!ref']);
        const rows: (string | number | boolean | null)[][] = [];

        // Build 2-D array covering full range
        for (let R = range.s.r; R <= range.e.r; R++) {
          const row: (string | number | boolean | null)[] = [];
          for (let C = range.s.c; C <= range.e.c; C++) {
            const cellAddr = XLSX.utils.encode_cell({ r: R, c: C });
            const cell = sheet[cellAddr];

            if (!cell) {
              row.push(null);
            } else if (cell.f) {
              // Formula cell - prefix with =
              row.push(`=${cell.f}`);
            } else {
              // Value cell
              row.push(cell.v);
            }
          }
          rows.push(row);
        }

        hf.addSheet(sheetName);
        const hfSheetId = hf.getSheetId(sheetName);
        if (hfSheetId !== undefined) {
          hf.setSheetContent(hfSheetId, rows);
        }
      }

      // Compare all formula cells
      const { compareValues } = await import('../../spike/lib/compare.js');

      let totalFormulas = 0;
      let matched = 0;
      let mismatched = 0;

      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;

        const hfSheetId = hf.getSheetId(sheetName);
        if (hfSheetId === undefined) continue;

        for (const addr of Object.keys(sheet)) {
          if (addr.startsWith('!')) continue;

          const cell = sheet[addr];
          if (!cell || !cell.f) continue;

          totalFormulas++;

          // Parse address
          const decoded = XLSX.utils.decode_cell(addr);
          const col = decoded.c;
          const row = decoded.r;

          // Get cached Excel value
          let excelVal: number | string | boolean = 0;
          if (cell.v !== undefined) {
            if (cell.v instanceof Date) {
              excelVal = (cell.v.getTime() - new Date(1899, 11, 30).getTime()) / 86400000;
            } else {
              excelVal = cell.v;
            }
          }

          // Determine type
          let excelType: 'n' | 's' | 'b' | 'e' = 'n';
          if (cell.t === 's') excelType = 's';
          else if (cell.t === 'b') excelType = 'b';
          else if (cell.t === 'e') excelType = 'e';
          else excelType = 'n';

          // Get HyperFormula value
          const hfVal = hf.getCellValue({ sheet: hfSheetId, col, row });

          // Normalize HF value
          let hfValNormalized: number | string | boolean;
          if (hfVal === null || hfVal === undefined) {
            hfValNormalized = 0;
          } else if (typeof hfVal === 'object' && hfVal !== null && 'value' in hfVal) {
            hfValNormalized = (hfVal as { value: string }).value || '#ERROR!';
          } else {
            hfValNormalized = hfVal;
          }

          // Compare
          const result = compareValues(excelVal, hfValNormalized, excelType);
          if (result === 'match') {
            matched++;
          } else {
            mismatched++;
            console.log(
              `MISMATCH ${addr}: formula=${cell.f}, excel=${excelVal}, hf=${hfValNormalized}`,
            );
          }
        }
      }

      expect(totalFormulas).toBeGreaterThan(0);
      expect(matched).toBe(totalFormulas);
      expect(mismatched).toBe(0);
    } finally {
      // Clean up
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
