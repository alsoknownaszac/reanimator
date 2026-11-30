/**
 * Test EDATE(45292, 2) - should be 45352 (Mar 1, 2024)
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../src/test-support/oracle.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
hf.addSheet('Sheet1');

// Verify dates
const d1 = hf.calculateFormula('=DATE(2024,1,1)', 0);
console.log(`DATE(2024,1,1) = ${d1} (expected 45292)`);

const d2 = hf.calculateFormula('=DATE(2024,3,1)', 0);
console.log(`DATE(2024,3,1) = ${d2} (expected 45352)`);

const edate = hf.calculateFormula('=EDATE(45292, 2)', 0);
console.log(`\nEDATE(45292, 2) = ${edate}`);
console.log(`Expected: 45352 (Mar 1, 2024)`);

// Trace through our algorithm
const DAY = 86400000;
const BASE = Date.UTC(1899, 11, 31);

function serialToDate(s: number): { y: number; m: number; d: number } {
  s = Math.trunc(s);
  if (s === 60) return { y: 1900, m: 2, d: 29 };
  const n = s < 60 ? s : s - 1;
  const dt = new Date(BASE + n * DAY);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

function dateToSerial(y: number, m: number, d: number): number {
  const days = Math.round((Date.UTC(y, m - 1, d) - BASE) / DAY);
  return days >= 60 ? days + 1 : days;
}

const { y, m, d } = serialToDate(45292);
console.log(`\nserialToDate(45292) = {y:${y}, m:${m}, d:${d}}`);

const total = y * 12 + (m - 1) + Math.trunc(2);
const ny = Math.floor(total / 12);
const nm = (((total % 12) + 12) % 12) + 1;
console.log(`target: {y:${ny}, m:${nm}}`);

const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
console.log(`days in month: ${dim}`);

const targetDay = Math.min(d, dim);
console.log(`targetDay: ${targetDay}`);

const result = dateToSerial(ny, nm, targetDay);
console.log(`dateToSerial(${ny}, ${nm}, ${targetDay}) = ${result}`);
