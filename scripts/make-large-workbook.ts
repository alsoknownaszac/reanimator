/**
 * Generate realistic synthetic large workbooks for load testing
 * Usage: tsx scripts/make-large-workbook.ts
 *
 * Generates workbooks of approximately 2,000, 10,000, and 19,000 formula cells
 * with realistic structure: multiple sheets, cross-sheet refs, dependency chains,
 * and a mix of supported functions.
 */
import * as XLSX from 'xlsx';
import HyperFormula from 'hyperformula';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

interface WorkbookSpec {
  targetFormulas: number;
  fileName: string;
}

const SPECS: WorkbookSpec[] = [
  { targetFormulas: 2000, fileName: 'synthetic-2k.xlsx' },
  { targetFormulas: 10000, fileName: 'synthetic-10k.xlsx' },
  { targetFormulas: 19000, fileName: 'synthetic-19k.xlsx' },
];

const SUPPORTED_FUNCTIONS = [
  'SUM',
  'SUMIF',
  'IF',
  'ROUND',
  'VLOOKUP',
  'PMT',
  'AVERAGE',
  'MIN',
  'MAX',
  'ABS',
  'SQRT',
  'POWER',
  'MOD',
  'CONCAT',
  'LEFT',
  'RIGHT',
  'LEN',
  'UPPER',
  'LOWER',
];

function generateWorkbook(spec: WorkbookSpec): Buffer {
  console.log(`\nGenerating ${spec.fileName} (target: ${spec.targetFormulas} formulas)...`);

  const wb = XLSX.utils.book_new();
  let totalFormulas = 0;

  // Determine number of sheets (3-7 sheets, more for larger workbooks)
  const numSheets = Math.min(7, Math.max(3, Math.floor(spec.targetFormulas / 3000)));
  const formulasPerSheet = Math.floor(spec.targetFormulas / numSheets);

  for (let sheetIdx = 0; sheetIdx < numSheets; sheetIdx++) {
    const sheetName = `Sheet${sheetIdx + 1}`;
    const data: any[][] = [];

    // Header row
    data.push(['ID', 'Value', 'Computed', 'Result', 'Status', 'Total']);

    // Calculate how many rows we need for this sheet
    // Each row will have ~4-5 formulas on average, targeting 5 for better coverage
    const targetRows = Math.floor(formulasPerSheet / 5);
    const numInputs = Math.floor(targetRows * 0.2); // 20% are plain inputs
    const numFormulaRows = targetRows - numInputs;

    // Generate input rows (plain numbers)
    for (let i = 0; i < numInputs; i++) {
      const id = i + 1;
      const value = Math.round(Math.random() * 1000);
      data.push([id, value, '', '', '', '']);
    }

    // Generate formula rows with varying complexity
    for (let i = 0; i < numFormulaRows; i++) {
      const rowNum = data.length + 1;
      const id = numInputs + i + 1;

      // Column B: Base value or reference to earlier cell
      let colB: any;
      if (Math.random() > 0.5 && rowNum > 10) {
        const refRow = Math.max(2, rowNum - Math.floor(Math.random() * 10));
        colB = { f: `B${refRow}*1.1` };
      } else {
        colB = Math.round(Math.random() * 500);
      }

      // Column C: Computed with functions (dependency chain depth 5-20)
      let colC: any;
      const funcChoice = Math.random();
      if (funcChoice < 0.2 && rowNum > 5) {
        // SUM of range
        const rangeStart = Math.max(2, rowNum - 5);
        colC = { f: `SUM(B${rangeStart}:B${rowNum - 1})` };
      } else if (funcChoice < 0.35 && rowNum > 3) {
        // AVERAGE
        const rangeStart = Math.max(2, rowNum - 3);
        colC = { f: `AVERAGE(B${rangeStart}:B${rowNum - 1})` };
      } else if (funcChoice < 0.5) {
        // ROUND with reference
        const refRow = Math.max(2, rowNum - Math.floor(Math.random() * 5));
        colC = { f: `ROUND(B${refRow}*1.05,2)` };
      } else if (funcChoice < 0.65) {
        // IF statement
        const refRow = Math.max(2, rowNum - 1);
        colC = { f: `IF(B${refRow}>500,B${refRow}*0.9,B${refRow}*1.1)` };
      } else if (funcChoice < 0.75 && rowNum > 4) {
        // MIN/MAX
        const rangeStart = Math.max(2, rowNum - 4);
        const func = Math.random() > 0.5 ? 'MIN' : 'MAX';
        colC = { f: `${func}(B${rangeStart}:B${rowNum - 1})` };
      } else {
        // Simple arithmetic
        const refRow = Math.max(2, rowNum - 1);
        colC = { f: `B${refRow}+100` };
      }

      // Column D: Result with more complex formulas
      let colD: any;
      const resultChoice = Math.random();
      if (resultChoice < 0.3) {
        colD = { f: `C${rowNum}*B${rowNum}` };
      } else if (resultChoice < 0.5 && rowNum > 10) {
        // SUMIF-like pattern
        const rangeStart = Math.max(2, rowNum - 8);
        colD = { f: `SUMIF(B${rangeStart}:B${rowNum},">100")` };
      } else if (resultChoice < 0.65) {
        colD = { f: `ROUND(C${rowNum}/B${rowNum},4)` };
      } else {
        colD = { f: `IF(C${rowNum}>B${rowNum},C${rowNum}-B${rowNum},0)` };
      }

      // Column E: Status (mix of text functions and logic)
      let colE: any;
      if (Math.random() < 0.4) {
        colE = { f: `IF(D${rowNum}>1000,"HIGH","NORMAL")` };
      } else if (Math.random() < 0.7) {
        colE = { f: `CONCAT("Status-",A${rowNum})` };
      } else {
        colE = { f: `LEFT(CONCAT("ID",A${rowNum}),5)` };
      }

      // Column F: Total (aggregation)
      const colF = { f: `B${rowNum}+C${rowNum}+D${rowNum}` };

      data.push([id, colB, colC, colD, colE, colF]);
    }

    // Add cross-sheet references if not the first sheet
    if (sheetIdx > 0) {
      const prevSheet = `Sheet${sheetIdx}`;
      // Add a summary row that references previous sheet
      const summaryRow = data.length + 1;
      data.push([
        'Summary',
        { f: `SUM(${prevSheet}!B2:B50)` },
        { f: `AVERAGE(${prevSheet}!C2:C50)` },
        { f: `MAX(${prevSheet}!D2:D50)` },
        'Cross-sheet',
        { f: `B${summaryRow}+C${summaryRow}` },
      ]);
    }

    // Create worksheet
    const ws = XLSX.utils.aoa_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);

    // Count formulas in this sheet
    let sheetFormulas = 0;
    Object.keys(ws).forEach((addr) => {
      if (addr[0] !== '!' && ws[addr].f) sheetFormulas++;
    });
    totalFormulas += sheetFormulas;
    console.log(`  ${sheetName}: ${sheetFormulas} formulas`);
  }

  console.log(`  Total: ${totalFormulas} formulas`);

  // Write to buffer
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  // Now compute cached values using HyperFormula
  console.log(`  Computing cached values with HyperFormula...`);

  // Convert sheets to 2D arrays for HyperFormula
  const sheetsData: Record<string, any[][]> = {};
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]!;
    // Get the range
    const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
    const data: any[][] = [];

    for (let R = range.s.r; R <= range.e.r; R++) {
      const row: any[] = [];
      for (let C = range.s.c; C <= range.e.c; C++) {
        const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
        const cell = ws[cellAddress];

        if (!cell) {
          row.push(null);
        } else if (cell.f) {
          // Formula - must be prefixed with =
          row.push('=' + cell.f);
        } else {
          // Value
          row.push(cell.v);
        }
      }
      data.push(row);
    }
    sheetsData[sheetName] = data;
  }

  const hf = HyperFormula.buildFromSheets(sheetsData, {
    licenseKey: 'gpl-v3',
    precisionRounding: 14,
  });

  // Write cached values back to workbook
  for (let sheetIdx = 0; sheetIdx < wb.SheetNames.length; sheetIdx++) {
    const sheetName = wb.SheetNames[sheetIdx]!;
    const ws = wb.Sheets[sheetName]!;

    Object.keys(ws).forEach((addr) => {
      if (addr[0] === '!') return;
      const cell = ws[addr];
      if (!cell || !cell.f) return;

      try {
        const colLetter = addr.match(/[A-Z]+/)?.[0];
        const rowNum = addr.match(/\d+/)?.[0];
        if (!colLetter || !rowNum) return;

        const col = XLSX.utils.decode_col(colLetter);
        const row = parseInt(rowNum) - 1;

        const hfValue = hf.getCellValue({ sheet: sheetIdx, col, row });

        if (hfValue !== null && typeof hfValue !== 'object') {
          if (typeof hfValue === 'number') {
            cell.v = hfValue;
            cell.t = 'n';
          } else if (typeof hfValue === 'string') {
            cell.v = hfValue;
            cell.t = 's';
          } else if (typeof hfValue === 'boolean') {
            cell.v = hfValue;
            cell.t = 'b';
          }
        }
      } catch (e) {
        // If HyperFormula can't compute, leave the cell without cached value
      }
    });
  }

  console.log(`  Cached values computed`);

  // Write final workbook with cached values
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

function main() {
  // Create output directory
  const outDir = join(process.cwd(), 'tmp', 'large');
  mkdirSync(outDir, { recursive: true });
  console.log(`Output directory: ${outDir}`);

  for (const spec of SPECS) {
    const buffer = generateWorkbook(spec);
    const outPath = join(outDir, spec.fileName);
    writeFileSync(outPath, buffer);

    // Report size
    const sizeKB = (buffer.length / 1024).toFixed(1);
    console.log(`  Wrote ${outPath} (${sizeKB} KB)`);
  }

  console.log('\n✓ All synthetic workbooks generated');
}

main();
