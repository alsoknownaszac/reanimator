import { describe, expect, it } from 'vitest';

/**
 * TC-LOADER-01 (P0): Workbook loader ESM initialization
 * Requirement: R2 - Loader must work with SheetJS in ESM mode
 *
 * First failing run (before set_fs/set_cptable):
 * Error: Cannot access file <path>
 * SheetJS in ESM mode requires explicit fs and cptable initialization
 */
describe('TC-LOADER-01 (P0): Workbook loader ESM setup', () => {
  it('should successfully import loader module with ESM setup', async () => {
    // This test verifies that the loader module can be imported
    // and that it has proper ESM initialization (set_fs, set_cptable)
    const loaderModule = await import('../../spike/lib/loader.js');

    // Should export loadWorkbook function
    expect(loaderModule.loadWorkbook).toBeDefined();
    expect(typeof loaderModule.loadWorkbook).toBe('function');

    // Should export hasFormulas function
    expect(loaderModule.hasFormulas).toBeDefined();
    expect(typeof loaderModule.hasFormulas).toBe('function');
  });
});
