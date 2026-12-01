/**
 * TC-WB-09: BIFF2-BIFF5 format support
 *
 * Tests that BIFF2 and BIFF5 workbooks are accepted and parsed,
 * while CSV renamed to .xls is still rejected.
 */
import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { DomainError } from '../../../src/http/schemas/errors.js';

describe('TC-WB-09: BIFF format support', () => {
  it('accepts BIFF2 workbook (magic bytes 0x09 0x00)', () => {
    // Create a minimal BIFF2 file
    // Note: SheetJS BIFF2 write has significant limitations and may not preserve formulas
    const ws = XLSX.utils.aoa_to_sheet([
      ['A', 'B'],
      [1, 2],
      [3, 4],
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    // Write as BIFF2
    const bytes = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'biff2' }));

    // Verify magic bytes match BIFF2 BOF pattern (0x09 0x00 or 0x09 0x02)
    expect(bytes[0]).toBe(0x09);
    expect([0x00, 0x02]).toContain(bytes[1]);

    // The key test: magic bytes should be accepted (parser doesn't throw on format check)
    // Note: This file will fail NO_FORMULAS check, which is expected and covered by Fix 2
    expect(() => parseWorkbook(bytes)).toThrow('Workbook contains no formula cells');
  });

  it('accepts BIFF5 workbook (OLE container with BIFF5 stream)', () => {
    // Create a BIFF5 workbook
    // Note: SheetJS writes BIFF5 as an OLE/CFBF container (magic 0xD0 0xCF), not raw BIFF5
    // Also note: SheetJS BIFF5 write has limitations and doesn't preserve formulas reliably
    const ws = XLSX.utils.aoa_to_sheet([
      ['X', 'Y'],
      [3, 4],
      [5, 6],
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    // Write as BIFF5
    const bytes = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'biff5' }));

    // Verify this is an OLE container (which we support via XLS_BIFF8 pattern)
    expect(bytes[0]).toBe(0xd0);
    expect(bytes[1]).toBe(0xcf);

    // The key test: OLE/BIFF5 format is accepted (parser doesn't throw on format check)
    // Note: This file will fail NO_FORMULAS check, which is expected and covered by Fix 2
    expect(() => parseWorkbook(bytes)).toThrow('Workbook contains no formula cells');
  });

  it('rejects CSV file renamed to .xls', () => {
    // Create CSV content
    const csvContent = 'A,B,C\n1,2,3\n4,5,6\n';
    const bytes = Buffer.from(csvContent, 'utf-8');

    // Should reject with UNSUPPORTED_FILE_TYPE
    expect(() => parseWorkbook(bytes)).toThrow(DomainError);
    expect(() => parseWorkbook(bytes)).toThrow('File is not .xls or .xlsx');
  });
});
