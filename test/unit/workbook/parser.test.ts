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

    // Add a formula so NO_FORMULAS doesn't trigger
    ws['A3'] = { f: '1+1', v: 2, t: 'n' };
    ws['!ref'] = 'A1:C3'; // Extend range to include formula

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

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
    ws['C1'] = { f: 'A1+B1', v: 3, t: 'n' };
    ws['!ref'] = 'A1:C1';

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
    ws2['A1'] = { f: 'Sheet1!A1*2', v: 20, t: 'n' };
    ws2['!ref'] = 'A1';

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
    ws['A2'] = { f: '1+1', v: 2, t: 'n' };
    ws['!ref'] = 'A1:A2';

    const wb = XLSX.utils.book_new();
    wb.Workbook = { WBProps: { date1904: false } };
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const workbook = parseWorkbook(bytes);

    expect(workbook.dateSystem).toBe('1900');
  });

  it('TC-WB-05: should parse defined names', () => {
    const ws = XLSX.utils.aoa_to_sheet([[1, 2, 3]]);

    // Add formula to avoid NO_FORMULAS
    ws['A2'] = { f: '1+1', v: 2, t: 'n' };
    ws['!ref'] = 'A1:C2';

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    // Add defined name
    if (!wb.Workbook) wb.Workbook = {};
    wb.Workbook.Names = [{ Name: 'MyRange', Ref: 'Sheet1!$A$1:$C$1' }];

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
    // Create a crafted ZIP with fake uncompressed size in central directory
    // ZIP structure: Local File Header + Data + Central Directory + EOCD

    // Local file header for entry "test.txt" (30 + 8 = 38 bytes header + filename)
    const localHeader = Buffer.alloc(38);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed to extract
    localHeader.writeUInt16LE(0, 6); // General purpose bit flag
    localHeader.writeUInt16LE(0, 8); // Compression method (stored)
    localHeader.writeUInt16LE(0, 10); // Last mod file time
    localHeader.writeUInt16LE(0, 12); // Last mod file date
    localHeader.writeUInt32LE(0, 14); // CRC-32
    localHeader.writeUInt32LE(5, 18); // Compressed size (5 bytes: "hello")
    localHeader.writeUInt32LE(5, 22); // Uncompressed size (5 bytes for local header)
    localHeader.writeUInt16LE(8, 26); // File name length
    localHeader.writeUInt16LE(0, 28); // Extra field length
    localHeader.write('test.txt', 30); // File name

    const fileData = Buffer.from('hello'); // Actual file content

    // Central directory file header (46 + 8 = 54 bytes)
    const cdHeader = Buffer.alloc(54);
    cdHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    cdHeader.writeUInt16LE(20, 4); // Version made by
    cdHeader.writeUInt16LE(20, 6); // Version needed to extract
    cdHeader.writeUInt16LE(0, 8); // General purpose bit flag
    cdHeader.writeUInt16LE(0, 10); // Compression method
    cdHeader.writeUInt16LE(0, 12); // Last mod file time
    cdHeader.writeUInt16LE(0, 14); // Last mod file date
    cdHeader.writeUInt32LE(0, 16); // CRC-32
    cdHeader.writeUInt32LE(5, 20); // Compressed size
    cdHeader.writeUInt32LE(150 * 1024 * 1024, 24); // FAKE uncompressed size: 150MB!
    cdHeader.writeUInt16LE(8, 28); // File name length
    cdHeader.writeUInt16LE(0, 30); // Extra field length
    cdHeader.writeUInt16LE(0, 32); // File comment length
    cdHeader.writeUInt16LE(0, 34); // Disk number start
    cdHeader.writeUInt16LE(0, 36); // Internal file attributes
    cdHeader.writeUInt32LE(0, 38); // External file attributes
    cdHeader.writeUInt32LE(0, 42); // Relative offset of local header
    cdHeader.write('test.txt', 46); // File name

    const cdSize = cdHeader.length;
    const cdOffset = localHeader.length + fileData.length;

    // End of Central Directory Record (22 bytes)
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
    eocd.writeUInt16LE(0, 4); // Number of this disk
    eocd.writeUInt16LE(0, 6); // Disk where central directory starts
    eocd.writeUInt16LE(1, 8); // Number of central directory records on this disk
    eocd.writeUInt16LE(1, 10); // Total number of central directory records
    eocd.writeUInt32LE(cdSize, 12); // Size of central directory
    eocd.writeUInt32LE(cdOffset, 16); // Offset of start of central directory
    eocd.writeUInt16LE(0, 20); // ZIP file comment length

    // Assemble the crafted ZIP
    const fakeZipBomb = Buffer.concat([localHeader, fileData, cdHeader, eocd]);

    // Test that it's rejected
    expect(() => parseWorkbook(fakeZipBomb)).toThrow('ZIP_TOO_LARGE');

    // Also verify normal files pass
    const ws = XLSX.utils.aoa_to_sheet([[1]]);
    ws['A2'] = { f: '1+1', v: 2 };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const normalBytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    expect(() => parseWorkbook(normalBytes)).not.toThrow('ZIP_TOO_LARGE');
  });

  it('TC-WB-08: should raise NO_FORMULAS when workbook has no formulas', () => {
    const ws = XLSX.utils.aoa_to_sheet([[1, 2, 3]]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    expect(() => parseWorkbook(bytes)).toThrow('no formula cells');
  });
});
