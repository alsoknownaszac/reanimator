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
