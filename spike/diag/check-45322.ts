import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';

const bytes = readFileSync('./demo/GOLD-02-loan.xlsx');
const workbook = parseWorkbook(bytes);

const loan = workbook.sheets.get('Loan');
if (!loan) process.exit(1);

// Check what B9 is
const b9 = loan.cells.get('B9');
console.log('B9 value:', b9?.value); // This was 45292

// Let me find any cell with value 45322
for (const [ref, cell] of loan.cells) {
  if (cell.value === 45322) {
    console.log(`Found 45322 at ${ref}: formula=${cell.formula}`);
  }
  if (cell.value === 45351) {
    console.log(`Found 45351 at ${ref}: formula=${cell.formula}`);
  }
}
