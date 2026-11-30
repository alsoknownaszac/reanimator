/**
 * TC-CG-FN-18: EDATE value tests against HyperFormula
 */
import { describe, it, expect } from 'vitest';
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadGenerated } from '../../src/domain/prove/load.js';

describe('TC-CG-FN-18: EDATE value tests', () => {
  // Test cases: [serial, months, expected]
  const cases: Array<[number, number, number | string]> = [
    [45322, 1, 45351],
    [45351, -1, 45322], // 31-Mar-2023 → 28-Feb-2023
    [44957, 1, 44986], // 31-Jan-2023 → 28-Feb-2023
    [45322, 1.9, 45351], // Truncates months
    [59, 1, 88], // Before fake leap day
    [60, 1, 89], // On fake Feb 29, 1900
    [61, -1, 33], // After fake leap day
    [1, -1, '#NUM!'], // Result < 1
  ];

  it('should match HyperFormula for all EDATE cases', () => {
    const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
    hf.addSheet('Sheet1');

    // Sanity assertions: verify oracle is configured correctly
    hf.setCellContents({ sheet: 0, col: 0, row: 0 }, [['=DATE(2024,2,29)']]);
    const date_2024_02_29 = hf.getCellValue({ sheet: 0, col: 0, row: 0 });
    expect(date_2024_02_29).toBe(45352); // HyperFormula with leapYear1900:true

    hf.setCellContents({ sheet: 0, col: 1, row: 0 }, [['=EDATE(45322,1)']]);
    const edate_45322_1 = hf.getCellValue({ sheet: 0, col: 1, row: 0 });
    expect(edate_45322_1).toBe(45351); // HyperFormula result

    // Create a minimal test module that exports fn_EDATE
    const testCode = `
// Minimal runtime for EDATE testing
type ExcelError = '#DIV/0!' | '#N/A' | '#NAME?' | '#NULL!' | '#NUM!' | '#REF!' | '#VALUE!';
type RuntimeValue = number | string | boolean | null | { error: ExcelError };

function isError(v: RuntimeValue): v is { error: ExcelError } {
  return typeof v === 'object' && v !== null && 'error' in v;
}

function toNumber(v: RuntimeValue): number | { error: ExcelError } {
  if (isError(v)) return v;
  if (typeof v === 'number') return v;
  if (v === null) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (trimmed === '' || /^\\s+$/.test(trimmed)) return { error: '#VALUE!' };
    if (/^0x/i.test(trimmed) || /infinity/i.test(trimmed)) return { error: '#VALUE!' };
    const n = Number(trimmed);
    if (isNaN(n)) return { error: '#VALUE!' };
    return n;
  }
  return { error: '#VALUE!' };
}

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

function fn_EDATE(start_date: RuntimeValue, months: RuntimeValue): RuntimeValue {
  if (isError(start_date)) return start_date;
  if (isError(months)) return months;
  
  const dateSerial = toNumber(start_date);
  if (isError(dateSerial)) return dateSerial;
  
  const monthsToAdd = toNumber(months);
  if (isError(monthsToAdd)) return monthsToAdd;
  
  if (dateSerial < 0) return { error: '#NUM!' };
  
  const { y, m, d } = serialToDate(Math.floor(dateSerial));
  
  const total = y * 12 + (m - 1) + Math.trunc(monthsToAdd);
  const ny = Math.floor(total / 12);
  const nm = (total % 12 + 12) % 12 + 1;
  
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  
  let targetDay = d;
  if (y === 1900 && m === 2 && d === 29) {
    if (ny !== 1900 || nm !== 2) {
      targetDay = Math.min(28, dim);
    }
  } else {
    targetDay = Math.min(d, dim);
  }
  
  const result = dateToSerial(ny, nm, targetDay);
  
  if (result < 1) return { error: '#NUM!' };
  
  return result;
}

export function compute(inputs: any): any {
  return { result: fn_EDATE(inputs.start, inputs.months) };
}
`;

    console.log('\nEDATE Test Results:');
    console.log('Input (serial) | Months | Ours     | HyperFormula | Match');
    console.log('---------------|--------|----------|--------------|------');

    const results: Array<{ inputs: string; ours: string; hf: string; match: boolean }> = [];

    for (const [serial, months, expected] of cases) {
      // Test with HyperFormula
      hf.setCellContents({ sheet: 0, col: 0, row: 0 }, [[serial]]);
      hf.setCellContents({ sheet: 0, col: 1, row: 0 }, [[months]]);
      hf.setCellContents({ sheet: 0, col: 2, row: 0 }, [['=EDATE(A1,B1)']]);

      const hfResult = hf.getCellValue({ sheet: 0, col: 2, row: 0 });
      const hfStr =
        typeof hfResult === 'object' && hfResult !== null && 'value' in hfResult
          ? String(hfResult.value)
          : String(hfResult);

      // Test with our implementation
      const compute = loadGenerated(testCode);
      const ourOutput = compute({ start: serial, months: months });
      const ourResult = ourOutput.result;

      let ourStr: string;
      if (typeof ourResult === 'object' && ourResult !== null && 'error' in ourResult) {
        ourStr = ourResult.error;
      } else {
        ourStr = String(ourResult);
      }

      const match = ourStr === hfStr;

      console.log(
        `${String(serial).padStart(14)} | ${String(months).padStart(6)} | ${ourStr.padStart(8)} | ${hfStr.padStart(12)} | ${match ? '✓' : '✗'}`,
      );

      results.push({
        inputs: `EDATE(${serial}, ${months})`,
        ours: ourStr,
        hf: hfStr,
        match,
      });

      // Assert match
      expect(ourStr).toBe(hfStr);
    }

    // All tests should pass
    expect(results.every((r) => r.match)).toBe(true);
  });
});
