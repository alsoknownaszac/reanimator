import * as XLSX from 'xlsx';
import * as fs from 'fs';
import * as cpexcel from 'xlsx/dist/cpexcel.full.mjs';

XLSX.set_fs(fs);
XLSX.set_cptable(cpexcel);

// Check the first 1904 file with two methods
const filePath = 'spike/data/nuix/benjamin_rogers_000_1_1.pst.71.xls';

const wb = XLSX.readFile(filePath, { cellFormula: true, cellNF: true });

console.log('=== Method 1: Workbook.WBProps.date1904 ===');
console.log('date1904 property:', wb.Workbook?.WBProps?.date1904);

console.log('\n=== Method 2: Check if workbook has date cells ===');
// If a workbook has a date cell, we can infer the date system by checking the serial number
// In 1904 system, Jan 1, 1904 is day 0
// In 1900 system, Jan 1, 1900 is day 1

let foundDateCell = false;
for (const sheetName of wb.SheetNames) {
  const sheet = wb.Sheets[sheetName];
  if (!sheet) continue;

  for (const addr of Object.keys(sheet)) {
    if (addr.startsWith('!')) continue;
    const cell = sheet[addr];
    if (cell && cell.t === 'd' && cell.v instanceof Date) {
      console.log(`Found date cell ${addr}: value=${cell.v}, raw=${cell.w}`);
      foundDateCell = true;
      break;
    }
  }
  if (foundDateCell) break;
}

if (!foundDateCell) {
  console.log('No date cells found in this workbook');
}

console.log('\n=== Conclusion ===');
console.log(
  'The workbook.Workbook.WBProps.date1904 property is the authoritative detection method.',
);
console.log(
  'Detection is:',
  wb.Workbook?.WBProps?.date1904 ? 'CORRECT (1904 system detected)' : 'using 1900 system',
);
