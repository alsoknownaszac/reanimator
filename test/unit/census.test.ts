import { describe, expect, it } from 'vitest';

/**
 * TC-CENSUS-01 (P0): Function census computation logic
 * Requirement: R2 - Function census counts cells and files per function correctly
 */
describe('TC-CENSUS-01 (P0): Function census counts', () => {
  it('should count functions and compute cumulative % correctly', async () => {
    // Mock formulas from an imaginary workbook
    const formulas = [
      '=SUM(1,2,3)',
      '=IF(A1>0,1,0)',
      '=VLOOKUP(1,A1:B10,2,FALSE)',
      '=SUM(A1:A3)',
      '=IF(B1<10,"yes","no")',
    ];

    // Import census logic (will be implemented)
    const { extractAndCountFunctions } = await import('../../spike/lib/census-lib.js');

    const result = extractAndCountFunctions(formulas, 'test-file.xlsx');

    // Expected: SUM=2 cells (40%), IF=2 cells (40%), VLOOKUP=1 cell (20%)
    expect(result.totalCells).toBe(5);
    expect(result.functions).toHaveLength(3);

    const sumEntry = result.functions.find((f: any) => f.name === 'SUM');
    expect(sumEntry).toBeDefined();
    if (sumEntry) {
      expect(sumEntry.cells).toBe(2);
      expect(sumEntry.cellsPct).toBeCloseTo(40.0, 1);
    }

    const ifEntry = result.functions.find((f: any) => f.name === 'IF');
    expect(ifEntry).toBeDefined();
    if (ifEntry) {
      expect(ifEntry.cells).toBe(2);
    }

    const vlookupEntry = result.functions.find((f: any) => f.name === 'VLOOKUP');
    expect(vlookupEntry).toBeDefined();
    if (vlookupEntry) {
      expect(vlookupEntry.cells).toBe(1);
    }

    // Check cumulative % (sorted descending by cells)
    // Both SUM and IF have 2 cells, then VLOOKUP with 1
    const sorted = [...result.functions].sort((a: any, b: any) => b.cells - a.cells);
    if (sorted[0]) expect(sorted[0].cumulativePct).toBeCloseTo(40.0, 1); // First function: 40%
    if (sorted[1]) expect(sorted[1].cumulativePct).toBeCloseTo(80.0, 1); // Second: 40% + 40% = 80%
    if (sorted[2]) expect(sorted[2].cumulativePct).toBeCloseTo(100.0, 1); // Third: 100%
  });
});

/**
 * TC-CENSUS-02 (P0): String literal stripping
 * Requirement: R2.5 - String literals in formulas must not be counted as functions
 */
describe('TC-CENSUS-02 (P0): String literal stripping', () => {
  it('should not count function names inside string literals', async () => {
    // Formula contains "SUM(" in a string literal
    const formulas = ['=IF(A1="SUM(",1,2)'];

    const { extractAndCountFunctions } = await import('../../spike/lib/census-lib.js');
    const result = extractAndCountFunctions(formulas, 'test-file.xlsx');

    // Should only find IF, not SUM
    expect(result.functions).toHaveLength(1);
    const firstFunc = result.functions[0];
    if (firstFunc) {
      expect(firstFunc.name).toBe('IF');
      expect(firstFunc.cells).toBe(1);
    }

    // Should NOT have SUM
    const sumEntry = result.functions.find((f: any) => f.name === 'SUM');
    expect(sumEntry).toBeUndefined();
  });
});

/**
 * TC-CENSUS-03 (P0): Coverage calculation with mixed formula types
 * Requirement: R2 - Coverage must handle no-function cells, nested functions, custom functions
 */
describe('TC-CENSUS-03 (P0): Coverage calculation', () => {
  it('should correctly classify formulas and compute coverage', async () => {
    // Mix of formula types:
    const formulas = [
      '=A1+B2', // No function
      '=SUM(IF(A1>0,B1:B10,C1:C10))', // Nested, multiple functions
      '=CUSTOMFUNC(A1)', // Custom/unknown function
      '=ROUND(A1,2)', // Standard Excel function
    ];

    const { extractAndCountFunctions } = await import('../../spike/lib/census-lib.js');
    const result = extractAndCountFunctions(formulas, 'test-file.xlsx');

    // Should identify 3 Excel functions (SUM, IF, ROUND)
    expect(result.totalCells).toBe(4);
    expect(result.formulaCellsWithNoFunction).toBe(1); // =A1+B2

    // Check individual functions
    const sumEntry = result.functions.find((f: any) => f.name === 'SUM');
    const ifEntry = result.functions.find((f: any) => f.name === 'IF');
    const roundEntry = result.functions.find((f: any) => f.name === 'ROUND');
    const customEntry = result.functions.find((f: any) => f.name === 'CUSTOMFUNC');

    expect(sumEntry).toBeDefined();
    expect(ifEntry).toBeDefined();
    expect(roundEntry).toBeDefined();
    expect(customEntry).toBeDefined();

    // Each function appears once (even though formula #2 has nested functions)
    if (sumEntry) expect(sumEntry.cells).toBe(1);
    if (ifEntry) expect(ifEntry.cells).toBe(1);
    if (roundEntry) expect(roundEntry.cells).toBe(1);
    if (customEntry) expect(customEntry.cells).toBe(1);
  });
});
