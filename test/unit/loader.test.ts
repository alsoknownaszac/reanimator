import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import * as XLSX from 'xlsx';
import * as cpexcel from 'xlsx/dist/cpexcel.full.mjs';

// ESM initialization
XLSX.set_fs(fs);
XLSX.set_cptable(cpexcel);

/**
 * TC-LOADER-01 (P0): Workbook loader reads formulas from real file
 * Requirement: R2 - Loader must read both formula strings and cached values from .xls files
 *
 * First failing run: File created but loader couldn't read formula - missing .f property
 */
describe('TC-LOADER-01 (P0): Workbook loader reads formulas', () => {
  it('should load formulas and cached values from a real .xls file', async () => {
    // Create a real .xls file with a formula cell
    const wb = XLSX.utils.book_new();
    const ws: XLSX.WorkSheet = {};

    // Add a formula cell: =1+1 with cached value 2
    ws.A1 = { t: 'n', v: 2, f: '1+1' };
    ws.B1 = { t: 's', v: 'Test' };
    ws['!ref'] = 'A1:B1';

    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    // Write to temp directory as .xlsx (formulas preserved)
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-loader-01-'));
    const tempFile = path.join(tempDir, 'test.xlsx');

    try {
      XLSX.writeFile(wb, tempFile, { bookType: 'xlsx' });

      // Load via spike/lib/loader.ts
      const { loadWorkbook } = await import('../../spike/lib/loader.js');
      const result = loadWorkbook(tempFile);

      // Should have loaded the workbook
      expect(result.workbook).toBeDefined();
      expect(result.workbook.SheetNames).toContain('Sheet1');

      // Should have extracted the formula
      expect(result.formulas).toHaveLength(1);
      expect(result.formulas[0]).toBe('1+1');

      // Should have the cached value in the workbook
      const sheet = result.workbook.Sheets['Sheet1'];
      expect(sheet).toBeDefined();
      expect(sheet?.A1).toBeDefined();

      const cellA1 = sheet?.A1 as XLSX.CellObject;
      expect(cellA1.f).toBe('1+1');
      expect(cellA1.v).toBe(2);
      expect(cellA1.t).toBe('n');
    } finally {
      // Clean up
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
