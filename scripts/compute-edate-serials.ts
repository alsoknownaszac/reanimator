/**
 * Compute correct EDATE serials for GOLD-02 fixture
 * Using corrected oracle config with nullDate 1899-12-31
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../src/test-support/oracle.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
hf.addSheet('Sheet1');

const startSerial = 45292; // Excel serial for Jan 1, 2024

console.log('EDATE serials for GOLD-02 (starting from 45292 = Jan 1, 2024):');
console.log('[');

for (let i = 0; i < 12; i++) {
  const formula = `=EDATE(${startSerial}, ${i})`;
  const result = hf.calculateFormula(formula, 0);
  console.log(`  ${result}, // month ${i}`);
}

console.log(']');
