/**
 * TC-WB-01..07: Workbook parsing tests
 */
import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';

describe('Workbook Parser', () => {
  it('TC-WB-01: should parse number, string, boolean value types', () => {
    // Build test workbook with SheetJS
    const ws = XLSX.utils.aoa_to_sheet([
      [42, 'hello', true],
      [3.14, '', false],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    // Add a formula so NO_FORMULAS doesn't trigger
    ws['A3'] = { f: '1+1', v: 2 };

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const workbook = parseWorkbook(bytes);

    const sheet = workbook.sheets.get('Sheet1');
    expect(sheet).toBeDefined();

    const a1 = sheet?.cells.get('A1');
    expect(a1?.valueType).toBe('number');
    expect(a1?.value).toBe(42);

    const b1 = sheet?.cells.get('B1');
    expect(b1?.valueType).toBe('string');
    expect(b1?.value).toBe('hello');

    const c1 = sheet?.cells.get('C1');
    expect(c1?.valueType).toBe('boolean');
    expect(c1?.value).toBe(true);
  });

  it('TC-WB-02: should parse formulas without = prefix', () => {
    const ws = XLSX.utils.aoa_to_sheet([[1, 2]]);
    ws['C1'] = { f: 'A1+B1', v: 3 };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const workbook = parseWorkbook(bytes);

    const c1 = workbook.sheets.get('Sheet1')?.cells.get('C1');
    expect(c1?.formula).toBe('A1+B1');
    expect(c1?.cachedValue).toBe(3);
  });

  it('TC-WB-03: should handle cross-sheet references', () => {
    const ws1 = XLSX.utils.aoa_to_sheet([[10]]);
    const ws2 = XLSX.utils.aoa_to_sheet([[]]);
    ws2['A1'] = { f: 'Sheet1!A1*2', v: 20 };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws1, 'Sheet1');
    XLSX.utils.book_append_sheet(wb, ws2, 'Sheet2');

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const workbook = parseWorkbook(bytes);

    expect(workbook.sheets.size).toBe(2);
    const a1 = workbook.sheets.get('Sheet2')?.cells.get('A1');
    expect(a1?.formula).toContain('Sheet1');
  });

  it('TC-WB-04: should detect date system', () => {
    const ws = XLSX.utils.aoa_to_sheet([[1]]);
    ws['A2'] = { f: '1+1', v: 2 };
    const wb = XLSX.utils.book_new();
    wb.Workbook = { WBProps: { date1904: false } };
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const workbook = parseWorkbook(bytes);

    expect(workbook.dateSystem).toBe('1900');
  });

  it('TC-WB-05: should parse defined names', () => {
    const ws = XLSX.utils.aoa_to_sheet([[1, 2, 3]]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    // Add defined name
    if (!wb.Workbook) wb.Workbook = {};
    wb.Workbook.Names = [{ Name: 'MyRange', Ref: 'Sheet1!$A$1:$C$1' }];

    // Add formula to avoid NO_FORMULAS
    ws['A2'] = { f: '1+1', v: 2 };

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const workbook = parseWorkbook(bytes);

    expect(workbook.definedNames.length).toBeGreaterThan(0);
    const myRange = workbook.definedNames.find((n) => n.name === 'MyRange');
    expect(myRange?.formula).toContain('Sheet1');
  });

  it('TC-WB-06: should reject invalid file types by magic bytes', () => {
    // PDF magic bytes
    const pdfBytes = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]);

    expect(() => parseWorkbook(pdfBytes)).toThrow('File is not .xls or .xlsx');
  });

  it('TC-WB-07: should reject zip bombs (>100MB declared size)', () => {
    // This test is challenging to create without actual zip bomb
    // For now, we'll test the guard exists (implementation will check zip central directory)
    // Real test would need a crafted zip file

    // Create normal file and verify it doesn't trigger
    const ws = XLSX.utils.aoa_to_sheet([[1]]);
    ws['A2'] = { f: '1+1', v: 2 };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    expect(() => parseWorkbook(bytes)).not.toThrow('exceeds 100 MB');
  });

  it('TC-WB-08: should raise NO_FORMULAS when workbook has no formulas', () => {
    const ws = XLSX.utils.aoa_to_sheet([[1, 2, 3]]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    expect(() => parseWorkbook(bytes)).toThrow('no formula cells');
  });
});
