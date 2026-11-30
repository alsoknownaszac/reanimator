/**
 * TC-ORACLE-01: Verify HyperFormula oracle configuration
 * Tests that the shared oracle config produces Excel-compatible date serials
 */

import { describe, it, expect } from 'vitest';
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';

describe('TC-ORACLE-01: Oracle configuration', () => {
  it('should produce Excel-compatible date serials', () => {
    const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
    hf.addSheet('Sheet1');

    // DATE(1900,1,1) = 1
    const d1 = hf.calculateFormula('=DATE(1900,1,1)', 0);
    expect(d1).toBe(1);

    // DATE(1900,2,28) = 59 (day before fake leap day)
    const d2 = hf.calculateFormula('=DATE(1900,2,28)', 0);
    expect(d2).toBe(59);

    // DATE(1900,3,1) = 61 (day after fake leap day 60)
    const d3 = hf.calculateFormula('=DATE(1900,3,1)', 0);
    expect(d3).toBe(61);

    // DATE(2023,1,31) = 44957
    const d4 = hf.calculateFormula('=DATE(2023,1,31)', 0);
    expect(d4).toBe(44957);

    // DATE(2024,1,1) = 45292
    const d5 = hf.calculateFormula('=DATE(2024,1,1)', 0);
    expect(d5).toBe(45292);

    // DATE(2024,2,29) = 45351 (2024 is a real leap year)
    const d6 = hf.calculateFormula('=DATE(2024,2,29)', 0);
    expect(d6).toBe(45351);

    // DATE(2024,3,1) = 45352
    const d7 = hf.calculateFormula('=DATE(2024,3,1)', 0);
    expect(d7).toBe(45352);
  });
});
