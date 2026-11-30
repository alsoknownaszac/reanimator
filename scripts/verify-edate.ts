/**
 * Verify EDATE results with corrected oracle
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../src/test-support/oracle.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
hf.addSheet('Sheet1');

// 45322 should be 31-Jan-2024
const d1 = hf.calculateFormula('=DATE(2024,1,31)', 0);
console.log(`DATE(2024,1,31) = ${d1} (expected 45322)`);

// 45351 should be 29-Feb-2024 (real leap year)
const d2 = hf.calculateFormula('=DATE(2024,2,29)', 0);
console.log(`DATE(2024,2,29) = ${d2} (expected 45351)`);

// 45352 should be 1-Mar-2024
const d3 = hf.calculateFormula('=DATE(2024,3,1)', 0);
console.log(`DATE(2024,3,1) = ${d3} (expected 45352)`);

// Now test EDATE(45322, 1) - should be 29-Feb-2024 = 45351
const edate1 = hf.calculateFormula('=EDATE(45322, 1)', 0);
console.log(`\nEDATE(45322, 1) = ${edate1} (31-Jan-2024 + 1 month = 29-Feb-2024)`);
console.log(`Expected: 45351 (29-Feb-2024)`);

// And EDATE(44957, 1) - should be 28-Feb-2023 = 44985
const d4 = hf.calculateFormula('=DATE(2023,1,31)', 0);
console.log(`\nDATE(2023,1,31) = ${d4} (expected 44957)`);

const d5 = hf.calculateFormula('=DATE(2023,2,28)', 0);
console.log(`DATE(2023,2,28) = ${d5} (expected 44985)`);

const edate2 = hf.calculateFormula('=EDATE(44957, 1)', 0);
console.log(`\nEDATE(44957, 1) = ${edate2} (31-Jan-2023 + 1 month = 28-Feb-2023)`);
console.log(`Expected: 44985 (28-Feb-2023)`);
