/**
 * TC-ORACLE-01: Verify HyperFormula oracle configuration
 * Tests that the shared oracle config produces Excel-compatible date serials
 */

import { describe, it, expect } from 'vitest';
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../support/runtime-loader.js';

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
  });

  it('with A1 empty, =A1 evaluates to 0', () => {
    const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
    const sheetName = hf.addSheet('Sheet1');
    const sheetId = hf.getSheetId(sheetName)!;

    // A1 is empty (default)
    // Set formula =A1 in B1
    hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=A1']]);

    // Result should be 0 (Excel's behavior with evaluateNullToZero: true)
    const result = hf.getCellValue({ sheet: sheetId, col: 1, row: 0 });
    expect(result).toBe(0);
  });
});

describe('TC-ORACLE-02: Oracle type handling', () => {
  it('should correctly represent blank vs empty text using formulas', () => {
    const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
    hf.addSheet('Sheet1');

    // A1 = null (blank cell)
    hf.setCellContents({ sheet: 0, col: 0, row: 0 }, [[null]]);

    // A2 = ="" (empty text via formula)
    hf.setCellContents({ sheet: 0, col: 0, row: 1 }, [[`=""`]]);

    // A3 = "text" (non-empty text via formula)
    hf.setCellContents({ sheet: 0, col: 0, row: 2 }, [[`="text"`]]);

    // B1 = ISBLANK(A1) should be TRUE (null is blank)
    hf.setCellContents({ sheet: 0, col: 1, row: 0 }, [['=ISBLANK(A1)']]);
    expect(hf.getCellValue({ sheet: 0, col: 1, row: 0 })).toBe(true);

    // B2 = ISBLANK(A2) should be FALSE (="" is text, not blank)
    hf.setCellContents({ sheet: 0, col: 1, row: 1 }, [['=ISBLANK(A2)']]);
    expect(hf.getCellValue({ sheet: 0, col: 1, row: 1 })).toBe(false);

    // C1 = ISTEXT(A1) should be FALSE (blank is not text)
    hf.setCellContents({ sheet: 0, col: 2, row: 0 }, [['=ISTEXT(A1)']]);
    expect(hf.getCellValue({ sheet: 0, col: 2, row: 0 })).toBe(false);

    // C2 = ISTEXT(A2) should be TRUE (="" is text)
    hf.setCellContents({ sheet: 0, col: 2, row: 1 }, [['=ISTEXT(A2)']]);
    expect(hf.getCellValue({ sheet: 0, col: 2, row: 1 })).toBe(true);

    // C3 = ISTEXT(A3) should be TRUE
    hf.setCellContents({ sheet: 0, col: 2, row: 2 }, [['=ISTEXT(A3)']]);
    expect(hf.getCellValue({ sheet: 0, col: 2, row: 2 })).toBe(true);

    // D1 = A1+1 should be 1 (blank + number)
    hf.setCellContents({ sheet: 0, col: 3, row: 0 }, [['=A1+1']]);
    expect(hf.getCellValue({ sheet: 0, col: 3, row: 0 })).toBe(1);

    // D2 = A2+1: In Excel, "" + 1 = #VALUE!
    // HyperFormula DEVIATION: HF coerces "" to 0, returns 1
    hf.setCellContents({ sheet: 0, col: 3, row: 1 }, [['=A2+1']]);
    const emptyTextPlusNumber = hf.getCellValue({ sheet: 0, col: 3, row: 1 });
    expect(emptyTextPlusNumber).toBe(1); // HF behavior (Excel would return #VALUE!)

    // D3 = A3+1 should be #VALUE! ("text" + number)
    hf.setCellContents({ sheet: 0, col: 3, row: 2 }, [['=A3+1']]);
    const textPlusNumber = hf.getCellValue({ sheet: 0, col: 3, row: 2 });
    expect(textPlusNumber).toMatchObject({ value: '#VALUE!' });
  });
});

describe('TC-ORACLE-03: Harness smoke tests', () => {
  it('should correctly evaluate fixed examples through the property test harness', () => {
    const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
    const sheetName = hf.addSheet('Sheet1');
    const sheetId = hf.getSheetId(sheetName)!;
    const runtime = loadRuntime();

    console.log('\n=== TC-ORACLE-03: Harness smoke tests ===\n');

    // Helper to test one case
    const testCase = (
      name: string,
      setupValues: any[][],
      formula: string,
      ourFn: () => any,
      expected: any,
    ) => {
      console.log(`\n${name}:`);

      // Clear sheet
      for (let r = 0; r < 20; r++) {
        for (let c = 0; c < 20; c++) {
          hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
        }
      }

      // Write cells
      for (let r = 0; r < setupValues.length; r++) {
        for (let c = 0; c < setupValues[r].length; c++) {
          const v = setupValues[r][c];
          let cellValue: any;

          if (v === null || v === undefined) {
            cellValue = null;
          } else if (typeof v === 'string') {
            const escaped = v.replace(/"/g, '""');
            cellValue = `="${escaped}"`;
          } else {
            cellValue = v;
          }

          const addr = String.fromCharCode(65 + c) + (r + 1);
          console.log(`  Cell ${addr} = ${JSON.stringify(cellValue)}`);
          hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[cellValue]]);
        }
      }

      // Evaluate formula
      const formulaAddr = 'K11';
      console.log(`  Formula ${formulaAddr} = ${formula}`);
      hf.setCellContents({ sheet: sheetId, col: 10, row: 10 }, [[formula]]);
      const hfRaw = hf.getCellValue({ sheet: sheetId, col: 10, row: 10 });
      console.log(`  HF raw result: ${JSON.stringify(hfRaw)}`);

      // Normalize HF result
      let hfNorm = hfRaw;
      if (
        hfRaw &&
        typeof hfRaw === 'object' &&
        'value' in hfRaw &&
        typeof hfRaw.value === 'string' &&
        hfRaw.value.startsWith('#')
      ) {
        hfNorm = { value: hfRaw.value };
      }
      console.log(`  HF normalized: ${JSON.stringify(hfNorm)}`);

      // Our result - convert RuntimeValue to plain
      const ourRaw = ourFn();
      let ourNorm = ourRaw;
      if (ourRaw && typeof ourRaw === 'object' && 'error' in ourRaw) {
        ourNorm = { value: ourRaw.error };
      }
      console.log(`  Our result: ${JSON.stringify(ourNorm)}`);
      console.log(`  Expected: ${JSON.stringify(expected)}`);

      // Compare
      if (typeof expected === 'object' && 'value' in expected) {
        expect(hfNorm).toMatchObject(expected);
        expect(ourNorm).toMatchObject(expected);
      } else {
        expect(hfNorm).toBe(expected);
        expect(ourNorm).toBe(expected);
      }
    };

    // Test 1: SUM([1,2,3]) = 6
    testCase('SUM([1,2,3])', [[1, 2, 3]], '=SUM(A1:C1)', () => runtime.fn_SUM([[1, 2, 3]]), 6);

    // Test 2: blank + 5 = 5
    testCase('blank + 5', [[null, 5]], '=A1+B1', () => runtime.op_add(null, 5), 5);

    // Test 3: ROUND(2.5, 0) = 3
    testCase('ROUND(2.5, 0)', [[2.5, 0]], '=ROUND(A1,B1)', () => runtime.fn_ROUND(2.5, 0), 3);

    // Test 4: IF(TRUE, "a", "b") = "a"
    testCase(
      'IF(TRUE, "a", "b")',
      [[true, 'a', 'b']],
      '=IF(A1,B1,C1)',
      () => runtime.fn_IF(true, 'a', 'b'),
      'a',
    );

    // Test 5: LEFT("hello", 2) = "he"
    testCase(
      'LEFT("hello", 2)',
      [['hello', 2]],
      '=LEFT(A1,B1)',
      () => runtime.fn_LEFT('hello', 2),
      'he',
    );

    // Test 6: VLOOKUP(2, [[1,"a"],[2,"b"]], 2, FALSE) = "b"
    testCase(
      'VLOOKUP(2, table, 2, FALSE)',
      [
        [1, 'a'],
        [2, 'b'],
        [2, false],
      ], // lookup value and exact_match in separate row
      '=VLOOKUP(A3,A1:B2,2,C3)',
      () =>
        runtime.fn_VLOOKUP(
          2,
          [
            [1, 'a'],
            [2, 'b'],
          ],
          2,
          false,
        ),
      'b',
    );

    // Test 7: 1/0 = #DIV/0!
    testCase('1/0', [[1, 0]], '=A1/B1', () => runtime.op_divide(1, 0), { value: '#DIV/0!' });
  });
});
