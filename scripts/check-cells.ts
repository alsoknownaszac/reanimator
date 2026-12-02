import { readFileSync } from 'node:fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';

// Check GOLD-07 B26
const bytes7 = readFileSync('./demo/GOLD-07-schedule.xlsx');
const wb7 = parseWorkbook(bytes7);
const sheet7 = wb7.sheets.get('Schedule');
if (sheet7) {
  const b26 = sheet7.cells.get('B26');
  console.log('GOLD-07 B26:', b26?.formula, 'value:', b26?.value);
}

// Check GOLD-03 B10
const bytes3 = readFileSync('./demo/GOLD-03-payroll.xlsx');
const wb3 = parseWorkbook(bytes3);
const sheet3 = wb3.sheets.get('Payroll');
if (sheet3) {
  const b10 = sheet3.cells.get('B10');
  console.log('GOLD-03 B10:', b10?.formula, 'value:', b10?.value);
  const b8 = sheet3.cells.get('B8');
  console.log('GOLD-03 B8 (criteria):', b8?.formula || b8?.value);
}
