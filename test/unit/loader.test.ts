import { describe, expect, it } from 'vitest';

/**
 * TC-LOADER-01 (P0): Workbook loader can read XLS files with formulas
 * Requirement: R2 - Loader must extract formula strings from XLS files
 */
describe('TC-LOADER-01 (P0): Workbook loader reads formulas', () => {
  it('should load formulas from a real XLS file', async () => {
    // Use a real file from the corpus
    const testFile = 'spike/data/nuix/benjamin_rogers_000_1_1.pst.71.xls';

    // Import our loader
    const { loadWorkbook } = await import('../../spike/lib/loader.js');

    // Load the workbook
    const result = loadWorkbook(testFile);

    // Should have extracted formulas (we know from manual testing this file has formulas)
    expect(result.formulas.length).toBeGreaterThan(0);

    // Should have a workbook
    expect(result.workbook).toBeDefined();
    expect(result.workbook.SheetNames.length).toBeGreaterThan(0);

    // Should have the file path
    expect(result.filePath).toBe(testFile);

    // Verify formulas are strings
    for (const formula of result.formulas) {
      expect(typeof formula).toBe('string');
      expect(formula.length).toBeGreaterThan(0);
    }
  });
});
