import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';

const bytes = readFileSync('./demo/GOLD-02-loan.xlsx');
const workbook = parseWorkbook(bytes);

const loan = workbook.sheets.get('Loan');
if (!loan) {
  console.log('No Loan sheet');
  process.exit(1);
}

const b9 = loan.cells.get('B9');
console.log('Loan!B9 (start date):');
console.log('  value:', b9?.value);
console.log('  formula:', b9?.formula);

const b11 = loan.cells.get('B11');
console.log('\nLoan!B11 (EDATE result):');
console.log('  formula:', b11?.formula);
console.log('  cached value:', b11?.value);
console.log('  expected: 45351');

// Manual calculation
if (typeof b9?.value === 'number') {
  const startDate = b9.value;
  console.log(`\nStart serial: ${startDate}`);

  // Convert to date
  const excel1900 = new Date(Date.UTC(1899, 11, 30)); // Excel epoch
  const msPerDay = 24 * 60 * 60 * 1000;
  const startMs = excel1900.getTime() + startDate * msPerDay;
  const startDateObj = new Date(startMs);
  console.log(`Start date: ${startDateObj.toISOString().slice(0, 10)}`);

  // Add 2 months
  const endDateObj = new Date(startDateObj);
  endDateObj.setUTCMonth(endDateObj.getUTCMonth() + 2);
  console.log(`End date (+ 2 months): ${endDateObj.toISOString().slice(0, 10)}`);

  // Convert back to serial
  const endMs = endDateObj.getTime();
  const endSerial = Math.floor((endMs - excel1900.getTime()) / msPerDay);
  console.log(`End serial: ${endSerial}`);
}
