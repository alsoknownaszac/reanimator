import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';

const bytes = readFileSync('./demo/GOLD-01-pricing.xlsx');
const workbook = parseWorkbook(bytes);

console.log('Sheets:', Array.from(workbook.sheets.keys()));

const invoice = workbook.sheets.get('Invoice');
if (!invoice) {
  console.log('No Invoice sheet');
  process.exit(1);
}

const e2 = invoice.cells.get('E2');
console.log(`Invoice!E2:`);
console.log('  formula:', e2?.formula);
console.log('  value:', e2?.value);

const c2 = invoice.cells.get('C2');
console.log(`\nInvoice!C2:`);
console.log('  formula:', c2?.formula);
console.log('  value:', c2?.value);

const d2 = invoice.cells.get('D2');
console.log(`\nInvoice!D2:`);
console.log('  formula:', d2?.formula);
console.log('  value:', d2?.value);
