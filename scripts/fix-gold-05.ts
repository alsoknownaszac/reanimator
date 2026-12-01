/**
 * Fix GOLD-05 to add a cell that depends on the XIRR cell (B2)
 *
 * Current state:
 * - B2: =XIRR(A1:A3,B1:B3) [unsupported]
 * - B3: =NOW() [unsupported]
 * - B4: =SUM(1,2,3) [supported, but doesn't depend on B2 or B3]
 *
 * Fix: Change B4 to =B2+1, which is supported (arithmetic) but depends on unsupported B2
 */
import { readFileSync, writeFileSync } from 'fs';
import * as XLSX from 'xlsx';

const inputPath = 'demo/GOLD-05-unsupported.xlsx';
const bytes = readFileSync(inputPath);
const workbook = XLSX.read(bytes, { type: 'buffer' });

const sheet = workbook.Sheets['Unsupported'];
if (!sheet) {
  console.error('Sheet "Unsupported" not found');
  process.exit(1);
}

// Change B4 from =SUM(1,2,3) to =B2+1
// This makes B4 a supported formula (addition) that depends on unsupported B2 (XIRR)
sheet['B4'] = {
  t: 'n', // number type
  f: 'B2+1', // formula
  v: 0, // cached value (will be recalculated, but we set 0 as placeholder)
};

// Write the modified workbook
const output = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
writeFileSync(inputPath, output);

console.log('✓ Fixed GOLD-05-unsupported.xlsx');
console.log('  Changed B4 from =SUM(1,2,3) to =B2+1');
console.log('  B4 is now a supported formula that depends on unsupported B2');
