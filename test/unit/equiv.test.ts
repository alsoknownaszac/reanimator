import { describe, expect, it } from 'vitest';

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
