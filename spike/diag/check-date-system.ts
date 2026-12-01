import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';

const bytes = readFileSync('./demo/GOLD-02-loan.xlsx');
const wb = parseWorkbook(bytes);
console.log('Date system:', wb.dateSystem);

const loan = wb.sheets.get('Loan');
const b9 = loan?.cells.get('B9');
const b11 = loan?.cells.get('B11');

console.log('\nB9 (input):');
console.log('  value:', b9?.value);
console.log('B11 (EDATE result):');
console.log('  formula:', b11?.formula);
console.log('  cached value:', b11?.value);
