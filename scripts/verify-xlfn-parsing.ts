import { readFileSync } from 'fs';
import XLSX from 'xlsx';

const fileBytes = readFileSync('demo/GOLD-06-modern.xlsx');
const wb = XLSX.read(fileBytes);
const ws = wb.Sheets[wb.SheetNames[0]!];

console.log('Raw formulas from GOLD-06:\n');
let foundXlfn = 0;
for (const addr in ws) {
  if (addr[0] === '!') continue;
  const cell = ws[addr];
  if (cell.f && cell.f.includes('_xlfn')) {
    console.log(`${addr}: ${cell.f}`);
    foundXlfn++;
  }
}

console.log(`\n✓ Found ${foundXlfn} formulas with _xlfn prefix`);
