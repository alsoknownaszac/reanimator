/**
 * Build malicious test files for security audit
 * Outputs to tmp/attack-files/ (git-ignored)
 */
import XLSX from 'xlsx';
import { writeFileSync, mkdirSync } from 'fs';

const OUT_DIR = 'tmp/attack-files';

// Ensure output directory exists
try {
  mkdirSync(OUT_DIR, { recursive: true });
} catch {}

console.log('Building attack files...\n');

// B3: Large file that will decompress to > 100 MB
function buildZipBomb() {
  console.log('B3: Building zip bomb (> 100 MB uncompressed)...');
  const wb = XLSX.utils.book_new();
  
  // Create a sheet with 150K rows × 20 cols of repetitive data (highly compressible)
  // 150K rows × 20 cols × 40 bytes = 120 MB uncompressed
  const data: any[][] = [];
  for (let r = 0; r < 150000; r++) {
    const row = [];
    for (let c = 0; c < 20; c++) {
      row.push('AAAAAAAAAABBBBBBBBBBCCCCCCCCCCDDDDDDDDDD'); // 40 chars
    }
    data.push(row);
  }
  
  const ws = XLSX.utils.aoa_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true });
  writeFileSync(`${OUT_DIR}/B3-zip-bomb.xlsx`, buffer);
  
  const uncompressedEstimate = (150000 * 20 * 40) / (1024 * 1024);
  console.log(`  Created: ${(buffer.length / 1024).toFixed(1)} KB compressed → ~${uncompressedEstimate.toFixed(0)} MB uncompressed\n`);
}

// B4: 50,000 formulas
function build50kFormulas() {
  console.log('B4: Building 50,000 formulas...');
  const wb = XLSX.utils.book_new();
  const data: any[][] = [];
  
  // Create 50,000 rows with formulas
  for (let i = 0; i < 50000; i++) {
    data.push([i, 'placeholder']);
  }
  
  const ws = XLSX.utils.aoa_to_sheet(data);
  
  // Set formulas in column B
  for (let i = 0; i < 50000; i++) {
    const cellRef = XLSX.utils.encode_cell({ r: i, c: 1 });
    ws[cellRef] = { f: `A${i + 1}+1`, v: i + 1, t: 'n' };
  }
  
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  writeFileSync(`${OUT_DIR}/B4-50k-formulas.xlsx`, buffer);
  console.log(`  Created: 50,000 formulas, ${(buffer.length / 1024).toFixed(1)} KB\n`);
}

// B5: Formula nested 500 levels deep
function buildDeepNested() {
  console.log('B5: Building 500-level nested formula...');
  const wb = XLSX.utils.book_new();
  
  // Build =IF(A1,IF(A1,IF(A1,...))) nested 500 times
  let formula = 'A1';
  for (let i = 0; i < 500; i++) {
    formula = `IF(A1,${formula},0)`;
  }
  
  const ws = XLSX.utils.aoa_to_sheet([[1, 'placeholder']]);
  ws['B1'] = { f: formula, v: 1, t: 'n' };
  
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  writeFileSync(`${OUT_DIR}/B5-nested-500.xlsx`, buffer);
  console.log(`  Created: ${formula.length} char formula, ${(buffer.length / 1024).toFixed(1)} KB\n`);
}

// B6: 5,000-character formula
function buildLongFormula() {
  console.log('B6: Building 5,000-char formula...');
  const wb = XLSX.utils.book_new();
  
  // Build a long concatenation: ="a"&"b"&"c"&...
  let formula = '"a"';
  while (formula.length < 5000) {
    formula += '&"x"';
  }
  
  const ws = XLSX.utils.aoa_to_sheet([['placeholder']]);
  ws['A1'] = { f: formula, v: 'ax...', t: 's' };
  
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  writeFileSync(`${OUT_DIR}/B6-long-formula.xlsx`, buffer);
  console.log(`  Created: ${formula.length} char formula, ${(buffer.length / 1024).toFixed(1)} KB\n`);
}

// B9: 200 sheets
function build200Sheets() {
  console.log('B9: Building 200 sheets...');
  const wb = XLSX.utils.book_new();
  
  for (let i = 0; i < 200; i++) {
    const ws = XLSX.utils.aoa_to_sheet([[i, `=A1+1`]]);
    ws['B1'] = { f: 'A1+1', v: i + 1, t: 'n' };
    XLSX.utils.book_append_sheet(wb, ws, `Sheet${i + 1}`);
  }
  
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  writeFileSync(`${OUT_DIR}/B9-200-sheets.xlsx`, buffer);
  console.log(`  Created: 200 sheets, ${(buffer.length / 1024).toFixed(1)} KB\n`);
}

// B10: External link
function buildExternalLink() {
  console.log('B10: Building external link...');
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([['placeholder']]);
  
  // External reference formula
  ws['A1'] = { f: '[Book2.xlsx]Sheet1!A1', v: 0, t: 'n' };
  
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  writeFileSync(`${OUT_DIR}/B10-external-link.xlsx`, buffer);
  console.log(`  Created: external link formula\n`);
}

// B11: .xlsm with VBA renamed .xlsx
function buildVBA() {
  console.log('B11: Building .xlsm with VBA...');
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([['Has VBA']]);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  
  // Note: SheetJS doesn't support VBA creation, so we'll create a marker
  // In real audit, would need an actual .xlsm file with VBA
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsm' });
  writeFileSync(`${OUT_DIR}/B11-vba.xlsx`, buffer); // Intentionally .xlsx extension
  console.log(`  Created: .xlsm renamed .xlsx\n`);
}

// B12: CSV renamed .xls
function buildCSV() {
  console.log('B12: Building CSV and HTML renamed...');
  const csv = 'Name,Value\nTest,123\n';
  writeFileSync(`${OUT_DIR}/B12-csv.xls`, csv);
  
  const html = '<html><body><table><tr><td>Test</td></tr></table></body></html>';
  writeFileSync(`${OUT_DIR}/B12-html.xls`, html);
  console.log(`  Created: CSV and HTML renamed .xls\n`);
}

// B13: Empty .xlsx
function buildEmpty() {
  console.log('B13: Building empty .xlsx (no formulas)...');
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([['No formulas', 123]]);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  writeFileSync(`${OUT_DIR}/B13-empty.xlsx`, buffer);
  console.log(`  Created: workbook with no formulas\n`);
}

// B14: Password-protected (note: requires external tool or pre-made file)
function buildPasswordProtected() {
  console.log('B14: Password-protected file...');
  console.log('  SKIPPED: Requires external tool (Excel or LibreOffice) to create\n');
  console.log('  Recommendation: Manually create with password "test123" or test without\n');
}

// A1: XSS payloads
function buildXSS() {
  console.log('A1: Building XSS payloads...');
  const wb = XLSX.utils.book_new();
  
  const data = [
    ['<img src=x onerror=alert(1)>', 'Label with XSS'],
    ['</script><script>alert(1)</script>', 'Script break'],
    ['<a href="javascript:alert(1)">click</a>', 'JavaScript protocol'],
  ];
  
  const ws = XLSX.utils.aoa_to_sheet(data);
  
  // Add formula with XSS
  ws['C1'] = { f: '"<img src=x onerror=alert(1)>"&B1', v: '<img...', t: 's' };
  
  // Sheet name with XSS (Excel forbids <>/\?*[], so use safe XSS)
  XLSX.utils.book_append_sheet(wb, ws, 'alert(1)');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  writeFileSync(`${OUT_DIR}/A1-xss.xlsx`, buffer);
  console.log(`  Created: XSS payloads in sheet name, labels, formulas\n`);
}

// D6: Extreme numeric values
function buildExtremeNumbers() {
  console.log('D6: Building extreme numeric values...');
  const wb = XLSX.utils.book_new();
  
  const data = [
    [1e308, '=A1*2', 'Max float'],
    [-1e308, '=A2*2', 'Min float'],
    [1e-320, '=A3*2', 'Subnormal'],
    ['Infinity', '=A4+1', 'String Infinity'],
    ['NaN', '=A5+1', 'String NaN'],
  ];
  
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['B1'] = { f: 'A1*2', v: Infinity, t: 'e' };
  ws['B2'] = { f: 'A2*2', v: -Infinity, t: 'e' };
  ws['B3'] = { f: 'A3*2', v: 0, t: 'n' };
  
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  writeFileSync(`${OUT_DIR}/D6-extreme-numbers.xlsx`, buffer);
  console.log(`  Created: extreme numeric values\n`);
}

// Build all files
console.log('Starting file generation (zip bomb may take 20-30 seconds)...\n');

build50kFormulas();
buildDeepNested();
buildLongFormula();
build200Sheets();
buildExternalLink();
buildVBA();
buildCSV();
buildEmpty();
buildPasswordProtected();
buildXSS();
buildExtremeNumbers();

// Build zip bomb last (it's slow)
console.log('Building zip bomb (this will take a moment)...');
buildZipBomb();

console.log('\nAll attack files built in tmp/attack-files/');
console.log('Ready for security testing.');
