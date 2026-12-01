import { readFileSync } from 'fs';
import * as XLSX from 'xlsx';

const bytes = readFileSync('./demo/GOLD-02-loan.xlsx');
const wb = XLSX.read(bytes, { cellDates: true, type: 'buffer' });

const sheet = wb.Sheets['Loan'];
if (!sheet) {
  console.log('No Loan sheet');
  process.exit(1);
}

console.log('B9 (start date):');
console.log('  value:', sheet.B9?.v);
console.log('  raw:', sheet.B9?.w);

console.log('\nB11 (EDATE result):');
console.log('  value:', sheet.B11?.v);
console.log('  formula:', sheet.B11?.f);
console.log('  raw:', sheet.B11?.w);
