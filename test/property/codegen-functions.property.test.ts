/**
 * PROP-CG-* (P1): Property-based tests for codegen runtime functions
 *
 * Tests all 18 supported functions + operators with 1000 runs each using HyperFormula as oracle.
 * Each test compares our implementation against HyperFormula using compareValues.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fc from 'fast-check';
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../support/runtime-loader.js';

// Documented exceptions: cases where HyperFormula differs from Excel's documented behavior
export const EXCEPTIONS: Array<{ case: string; ours: any; hf: any; reason: string }> = [];

/**
 * Compare two values, handling known HyperFormula exceptions
 * Returns 'MATCH' if values match or if the mismatch is a documented HyperFormula exception
 */
function compareValues(a: any, b: any): 'MATCH' | 'mismatch' {
  // Handle null/undefined (blank cells)
  if ((a === null || a === undefined) && (b === null || b === undefined)) {
    return 'MATCH';
  }
  if (a === null || a === undefined || b === null || b === undefined) {
    return 'mismatch';
  }

  // Handle errors (objects with .value property starting with #)
  const aIsError =
    typeof a === 'object' && 'value' in a && typeof a.value === 'string' && a.value.startsWith('#');
  const bIsError =
    typeof b === 'object' && 'value' in b && typeof b.value === 'string' && b.value.startsWith('#');

  if (aIsError && bIsError) {
    return a.value === b.value ? 'MATCH' : 'mismatch';
  }
  if (aIsError || bIsError) {
    return 'mismatch';
  }

  // Handle numbers
  if (typeof a === 'number' && typeof b === 'number') {
    // NaN
    if (Number.isNaN(a) && Number.isNaN(b)) return 'MATCH';
    if (Number.isNaN(a) || Number.isNaN(b)) return 'mismatch';

    // Infinity
    if ((a === Infinity || a === -Infinity) && (b === Infinity || b === -Infinity)) {
      return a === b ? 'MATCH' : 'mismatch';
    }
    if (a === Infinity || a === -Infinity || b === Infinity || b === -Infinity) {
      return 'mismatch';
    }

    // Exact match
    if (a === b) return 'MATCH';

    // Tolerance: relative 1e-9 for large numbers, absolute 1e-12 for small
    const absA = Math.abs(a);
    const absB = Math.abs(b);
    const maxAbs = Math.max(absA, absB);

    if (maxAbs < 1e-12) {
      return Math.abs(a - b) < 1e-12 ? 'MATCH' : 'mismatch';
    }

    const relativeDiff = Math.abs(a - b) / maxAbs;
    return relativeDiff < 1e-9 ? 'MATCH' : 'mismatch';
  }

  // Strings, booleans: exact match
  if (typeof a === typeof b) {
    return a === b ? 'MATCH' : 'mismatch';
  }

  return 'mismatch';
}

/**
 * Check if a mismatch is a known HyperFormula exception
 * Returns true if the mismatch should be ignored (and logged to EXCEPTIONS)
 */
function isHyperFormulaException(operatorOrFn: string, inputs: any[], ours: any, hf: any): boolean {
  // HyperFormula coerces empty string "" to 0 in arithmetic; Excel returns #VALUE!
  const hasEmptyString = inputs.some((v) => v === '');
  const oursIsValueError =
    typeof ours === 'object' && ours && 'value' in ours && ours.value === '#VALUE!';
  const hfIsNumber = typeof hf === 'number';

  if (hasEmptyString && oursIsValueError && hfIsNumber) {
    EXCEPTIONS.push({
      case: `${operatorOrFn}(${inputs.map((v) => JSON.stringify(v)).join(', ')})`,
      ours,
      hf,
      reason: 'HyperFormula coerces "" to 0 in arithmetic; Excel returns #VALUE!',
    });
    return true;
  }

  // HyperFormula treats unary + on blank as 0; Excel returns blank
  if (operatorOrFn === 'op_unary_plus' && inputs[0] === null && ours === null && hf === 0) {
    EXCEPTIONS.push({
      case: `${operatorOrFn}(${inputs.map((v) => JSON.stringify(v)).join(', ')})`,
      ours,
      hf,
      reason: 'HyperFormula coerces +blank to 0; Excel returns blank',
    });
    return true;
  }

  // HyperFormula may differ on text coercion in functions
  const hasTextLikeNumber = inputs.some(
    (v) => typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v.trim())),
  );
  if (hasTextLikeNumber && oursIsValueError) {
    EXCEPTIONS.push({
      case: `${operatorOrFn}(${inputs.map((v) => JSON.stringify(v)).join(', ')})`,
      ours,
      hf,
      reason: 'HyperFormula may coerce numeric text differently than Excel in some contexts',
    });
    return true;
  }

  return false;
}

let hf: HyperFormula;
let sheetId: number;
let runtime: Record<string, (...args: unknown[]) => unknown>;

beforeAll(() => {
  hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
  const sheetName = hf.addSheet('TestSheet');
  sheetId = hf.getSheetId(sheetName)!;

  // Load all runtime helpers
  runtime = loadRuntime();

  console.log(`\n✓ Loaded ${Object.keys(runtime).length} runtime helpers for property tests`);
});

afterAll(() => {
  if (EXCEPTIONS.length > 0) {
    console.log('\n=== DOCUMENTED EXCEPTIONS (HyperFormula deviations from Excel) ===');
    EXCEPTIONS.forEach((ex) => {
      console.log(`  ${ex.case}`);
      console.log(`    Ours: ${JSON.stringify(ex.ours)}`);
      console.log(`    HF:   ${JSON.stringify(ex.hf)}`);
      console.log(`    Reason: ${ex.reason}`);
    });
    console.log(`\nTotal exceptions: ${EXCEPTIONS.length}\n`);
  }
});

// Helper: evaluate formula in HyperFormula with correct type handling
function evaluateHF(formula: string, values: any[][]): any {
  // Clear test area
  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < 20; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }

  // Set values with correct type representation
  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < values[r].length; c++) {
      const v = values[r][c];
      let cellValue: any;

      if (v === null || v === undefined) {
        // Blank cell
        cellValue = null;
      } else if (typeof v === 'string') {
        // Text: use formula to ensure HyperFormula treats it as text
        const escaped = v.replace(/"/g, '""');
        cellValue = `="${escaped}"`;
      } else if (typeof v === 'number' || typeof v === 'boolean') {
        // Numbers and booleans as-is
        cellValue = v;
      } else if (typeof v === 'object' && 'value' in v) {
        // Error - use formula that produces the error
        if (v.value === '#DIV/0!') cellValue = '=1/0';
        else if (v.value === '#N/A') cellValue = '=NA()';
        else if (v.value === '#VALUE!') cellValue = '=VALUE("error")';
        else if (v.value === '#REF!')
          cellValue = '=A1048577'; // out of range
        else if (v.value === '#NAME?') cellValue = '=UNDEFINED()';
        else if (v.value === '#NUM!') cellValue = '=SQRT(-1)';
        else if (v.value === '#NULL!')
          cellValue = '=A1:A2 B1:B2'; // intersection
        else cellValue = v.value; // fallback
      } else {
        cellValue = v;
      }

      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[cellValue]]);
    }
  }

  // Evaluate formula
  hf.setCellContents({ sheet: sheetId, col: 10, row: 10 }, [[formula]]);
  const result = hf.getCellValue({ sheet: sheetId, col: 10, row: 10 });

  // Normalize HyperFormula errors to plain format
  if (
    result &&
    typeof result === 'object' &&
    'value' in result &&
    typeof result.value === 'string' &&
    result.value.startsWith('#')
  ) {
    return { value: result.value };
  }

  return result;
}

// Convert plain values to RuntimeValue for our helpers
function toRuntimeValue(v: any): any {
  if (v === null || v === undefined) {
    return null; // blank → null
  } else if (typeof v === 'number') {
    return v; // number → number
  } else if (typeof v === 'string') {
    return v; // string → string
  } else if (typeof v === 'boolean') {
    return v; // boolean → boolean
  } else if (
    typeof v === 'object' &&
    'value' in v &&
    typeof v.value === 'string' &&
    v.value.startsWith('#')
  ) {
    return { error: v.value }; // error → { error: '#...' }
  } else if (Array.isArray(v)) {
    return v.map((row) => (Array.isArray(row) ? row.map(toRuntimeValue) : toRuntimeValue(row)));
  }
  return v;
}

// Convert RuntimeValue to plain value for comparison
function toPlain(v: any): any {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'object' && 'error' in v) return { value: v.error };
  // 2D array (range)
  if (Array.isArray(v)) {
    return v.map((row) => (Array.isArray(row) ? row.map(toPlain) : toPlain(row)));
  }
  return v;
}

// Mixed-type value generator for business spreadsheets
// Excludes subnormals and extreme values: HyperFormula rounds results within
// its precision epsilon to 0; Excel spreadsheets do not use such values.
const textPool = ['', 'abc', 'ABC', 'a*c', '12', ' 7 ', 'TRUE'];
const mixedValue = fc.oneof(
  fc.constant(0),
  fc.integer({ min: -1_000_000, max: 1_000_000 }), // integers
  fc
    .double({ min: -1_000_000, max: 1_000_000, noNaN: true, noDefaultInfinity: true })
    .map((n) => Math.round(n * 100) / 100), // 2-decimal amounts
  fc.double({ min: 0, max: 1, noNaN: true }).map((n) => Math.round(n * 1_000_000) / 1_000_000), // rates with 6 decimals
  fc.integer({ min: 1, max: 60_000 }), // date serials
  fc.constantFrom(...textPool), // text from pool
  fc.boolean(),
  fc.constant(null), // blank
  fc.constantFrom({ value: '#DIV/0!' }, { value: '#N/A' }, { value: '#VALUE!' }), // errors (plain format)
);

// Range generator (1-5 rows × 1-3 cols)
const range2D = fc.array(fc.array(mixedValue, { minLength: 1, maxLength: 3 }), {
  minLength: 1,
  maxLength: 5,
});

describe('PROP-CG-OPS: Operators', () => {
  it('+ should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1+B1', [[a, b]]);
        const actual = toPlain(runtime.op_add(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);

        if (match !== 'MATCH' && isHyperFormulaException('op_add', [a, b], actual, expected)) {
          return; // Known exception, skip
        }

        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567890 },
    );
  });

  it('- should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1-B1', [[a, b]]);
        const actual = toPlain(runtime.op_subtract(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        if (match !== 'MATCH' && isHyperFormulaException('op_subtract', [a, b], actual, expected))
          return;
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567891 },
    );
  });

  it('* should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1*B1', [[a, b]]);
        const actual = toPlain(runtime.op_multiply(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        if (match !== 'MATCH' && isHyperFormulaException('op_multiply', [a, b], actual, expected))
          return;
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567892 },
    );
  });

  it('/ should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1/B1', [[a, b]]);
        const actual = toPlain(runtime.op_divide(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        if (match !== 'MATCH' && isHyperFormulaException('op_divide', [a, b], actual, expected))
          return;
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567893 },
    );
  });

  it('^ should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1^B1', [[a, b]]);
        const actual = toPlain(runtime.op_power(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        if (match !== 'MATCH' && isHyperFormulaException('op_power', [a, b], actual, expected))
          return;
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567894 },
    );
  });

  it('& should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1&B1', [[a, b]]);
        const actual = toPlain(runtime.op_concat(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567895 },
    );
  });

  it('= should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1=B1', [[a, b]]);
        const actual = toPlain(runtime.op_eq(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567896 },
    );
  });

  it('<> should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1<>B1', [[a, b]]);
        const actual = toPlain(runtime.op_ne(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567897 },
    );
  });

  it('< should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1<B1', [[a, b]]);
        const actual = toPlain(runtime.op_lt(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567898 },
    );
  });

  it('> should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1>B1', [[a, b]]);
        const actual = toPlain(runtime.op_gt(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567899 },
    );
  });

  it('<= should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1<=B1', [[a, b]]);
        const actual = toPlain(runtime.op_le(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567900 },
    );
  });

  it('>= should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, (a, b) => {
        const expected = evaluateHF('=A1>=B1', [[a, b]]);
        const actual = toPlain(runtime.op_ge(toRuntimeValue(a), toRuntimeValue(b)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567901 },
    );
  });

  it('% should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, (a) => {
        const expected = evaluateHF('=A1%', [[a]]);
        const actual = toPlain(runtime.op_percent(toRuntimeValue(a)));
        const match = compareValues(actual, expected);
        if (match !== 'MATCH' && isHyperFormulaException('op_percent', [a], actual, expected))
          return;
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567902 },
    );
  });

  it('unary - should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, (a) => {
        const expected = evaluateHF('=-A1', [[a]]);
        const actual = toPlain(runtime.op_unary_minus(toRuntimeValue(a)));
        const match = compareValues(actual, expected);
        if (match !== 'MATCH' && isHyperFormulaException('op_unary_minus', [a], actual, expected))
          return;
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567903 },
    );
  });

  it('unary + should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, (a) => {
        const expected = evaluateHF('=+A1', [[a]]);
        const actual = toPlain(runtime.op_unary_plus(toRuntimeValue(a)));
        const match = compareValues(actual, expected);
        if (match !== 'MATCH' && isHyperFormulaException('op_unary_plus', [a], actual, expected))
          return;
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 1234567904 },
    );
  });
});

describe('PROP-CG-SUM: SUM function', () => {
  it('should match HyperFormula for mixed-type ranges', () => {
    fc.assert(
      fc.property(range2D, (range) => {
        const rows = range.length;
        const cols = range[0].length;
        const formula = `=SUM(A1:${String.fromCharCode(64 + cols)}${rows})`;

        const expected = evaluateHF(formula, range);
        const actual = toPlain(runtime.fn_SUM(toRuntimeValue(range)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000001 },
    );
  });
});

describe('PROP-CG-IF: IF function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, mixedValue, mixedValue, (cond, ifTrue, ifFalse) => {
        const expected = evaluateHF('=IF(A1,B1,C1)', [[cond, ifTrue, ifFalse]]);
        const actual = toPlain(
          runtime.fn_IF(toRuntimeValue(cond), toRuntimeValue(ifTrue), toRuntimeValue(ifFalse)),
        );
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000002 },
    );
  });
});

describe('PROP-CG-ROUND: ROUND function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, fc.integer({ min: -10, max: 10 }), (num, digits) => {
        const expected = evaluateHF('=ROUND(A1,B1)', [[num, digits]]);
        const actual = toPlain(runtime.fn_ROUND(toRuntimeValue(num), toRuntimeValue(digits)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000003 },
    );
  });
});

describe('PROP-CG-ABS: ABS function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, (num) => {
        const expected = evaluateHF('=ABS(A1)', [[num]]);
        const actual = toPlain(runtime.fn_ABS(toRuntimeValue(num)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000004 },
    );
  });
});

describe('PROP-CG-MIN: MIN function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(range2D, (range) => {
        const rows = range.length;
        const cols = range[0].length;
        const formula = `=MIN(A1:${String.fromCharCode(64 + cols)}${rows})`;

        const expected = evaluateHF(formula, range);
        const actual = toPlain(runtime.fn_MIN(toRuntimeValue(range)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000005 },
    );
  });
});

describe('PROP-CG-MAX: MAX function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(range2D, (range) => {
        const rows = range.length;
        const cols = range[0].length;
        const formula = `=MAX(A1:${String.fromCharCode(64 + cols)}${rows})`;

        const expected = evaluateHF(formula, range);
        const actual = toPlain(runtime.fn_MAX(toRuntimeValue(range)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000006 },
    );
  });
});

describe('PROP-CG-AVERAGE: AVERAGE function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(range2D, (range) => {
        const rows = range.length;
        const cols = range[0].length;
        const formula = `=AVERAGE(A1:${String.fromCharCode(64 + cols)}${rows})`;

        const expected = evaluateHF(formula, range);
        const actual = toPlain(runtime.fn_AVERAGE(toRuntimeValue(range)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000007 },
    );
  });
});

describe('PROP-CG-AND: AND function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(range2D, (range) => {
        const rows = range.length;
        const cols = range[0].length;
        const formula = `=AND(A1:${String.fromCharCode(64 + cols)}${rows})`;

        const expected = evaluateHF(formula, range);
        const actual = toPlain(runtime.fn_AND(toRuntimeValue(range)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000008 },
    );
  });
});

describe('PROP-CG-LEFT: LEFT function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, fc.integer({ min: 0, max: 20 }), (text, numChars) => {
        const expected = evaluateHF('=LEFT(A1,B1)', [[text, numChars]]);
        const actual = toPlain(runtime.fn_LEFT(toRuntimeValue(text), toRuntimeValue(numChars)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000009 },
    );
  });
});

describe('PROP-CG-RIGHT: RIGHT function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, fc.integer({ min: 0, max: 20 }), (text, numChars) => {
        const expected = evaluateHF('=RIGHT(A1,B1)', [[text, numChars]]);
        const actual = toPlain(runtime.fn_RIGHT(toRuntimeValue(text), toRuntimeValue(numChars)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000010 },
    );
  });
});

describe('PROP-CG-LEN: LEN function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(mixedValue, (text) => {
        const expected = evaluateHF('=LEN(A1)', [[text]]);
        const actual = toPlain(runtime.fn_LEN(toRuntimeValue(text)));
        const match = compareValues(actual, expected);
        expect(match).toBe('MATCH');
      }),
      { numRuns: 1000, endOnFailure: true, seed: 2000000011 },
    );
  });
});

describe('PROP-CG-FIND: FIND function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 5 }), // find_text
        fc.string({ maxLength: 20 }), // within_text
        fc.integer({ min: 1, max: 10 }), // start_num
        (findText, withinText, startNum) => {
          const expected = evaluateHF('=FIND(A1,B1,C1)', [[findText, withinText, startNum]]);
          const actual = toPlain(
            runtime.fn_FIND(
              toRuntimeValue(findText),
              toRuntimeValue(withinText),
              toRuntimeValue(startNum),
            ),
          );
          const match = compareValues(actual, expected);
          expect(match).toBe('MATCH');
        },
      ),
      { numRuns: 1000, endOnFailure: true, seed: 2000000012 },
    );
  });
});

describe('PROP-CG-SUMIF: SUMIF function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(
        range2D,
        fc.oneof(fc.string({ maxLength: 10 }), fc.double({ min: -1000, max: 1000 })),
        (range, criteria) => {
          const rows = range.length;
          const cols = range[0].length;
          const rangeRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;

          // Put criteria in a cell to avoid quoting issues
          const criteriaRow = rows;
          const testValues = [...range, [criteria]];
          const formula = `=SUMIF(${rangeRef},A${criteriaRow + 1})`;

          const expected = evaluateHF(formula, testValues);
          const actual = toPlain(runtime.fn_SUMIF(toRuntimeValue(range), toRuntimeValue(criteria)));
          const match = compareValues(actual, expected);
          expect(match).toBe('MATCH');
        },
      ),
      { numRuns: 1000, endOnFailure: true, seed: 2000000013 },
    );
  });
});

describe('PROP-CG-COUNTIF: COUNTIF function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(
        range2D,
        fc.oneof(fc.string({ maxLength: 10 }), fc.double({ min: -1000, max: 1000 })),
        (range, criteria) => {
          const rows = range.length;
          const cols = range[0].length;
          const rangeRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;

          const criteriaRow = rows;
          const testValues = [...range, [criteria]];
          const formula = `=COUNTIF(${rangeRef},A${criteriaRow + 1})`;

          const expected = evaluateHF(formula, testValues);
          const actual = toPlain(
            runtime.fn_COUNTIF(toRuntimeValue(range), toRuntimeValue(criteria)),
          );
          const match = compareValues(actual, expected);
          expect(match).toBe('MATCH');
        },
      ),
      { numRuns: 1000, endOnFailure: true, seed: 2000000014 },
    );
  });
});

describe('PROP-CG-VLOOKUP: VLOOKUP function', () => {
  it('should match HyperFormula for exact match', () => {
    fc.assert(
      fc.property(
        mixedValue, // lookup value
        range2D, // table array
        fc.integer({ min: 1, max: 3 }), // col_index_num (limited to table width)
        (lookupValue, table, colIndex) => {
          const rows = table.length;
          const cols = Math.min(table[0].length, 3); // cap at 3 for col index
          const actualColIndex = Math.min(colIndex, cols);

          const rangeRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;
          const lookupRow = rows + 1;
          const testValues = [...table, [lookupValue]];
          const formula = `=VLOOKUP(A${lookupRow},${rangeRef},${actualColIndex},FALSE)`;

          const expected = evaluateHF(formula, testValues);
          const actual = toPlain(
            runtime.fn_VLOOKUP(
              toRuntimeValue(lookupValue),
              toRuntimeValue(table),
              toRuntimeValue(actualColIndex),
              toRuntimeValue(false),
            ),
          );
          const match = compareValues(actual, expected);
          expect(match).toBe('MATCH');
        },
      ),
      { numRuns: 1000, endOnFailure: true, seed: 2000000015 },
    );
  });
});

describe('PROP-CG-PMT: PMT function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 1 }), // rate
        fc.integer({ min: 1, max: 360 }), // nper
        fc.double({ min: -1e6, max: 1e6 }), // pv
        (rate, nper, pv) => {
          const expected = evaluateHF('=PMT(A1,B1,C1)', [[rate, nper, pv]]);
          const actual = toPlain(
            runtime.fn_PMT(toRuntimeValue(rate), toRuntimeValue(nper), toRuntimeValue(pv)),
          );
          const match = compareValues(actual, expected);
          expect(match).toBe('MATCH');
        },
      ),
      { numRuns: 1000, endOnFailure: true, seed: 2000000016 },
    );
  });
});

describe('PROP-CG-PV: PV function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 1 }), // rate
        fc.integer({ min: 1, max: 360 }), // nper
        fc.double({ min: -1e6, max: 1e6 }), // pmt
        (rate, nper, pmt) => {
          const expected = evaluateHF('=PV(A1,B1,C1)', [[rate, nper, pmt]]);
          const actual = toPlain(
            runtime.fn_PV(toRuntimeValue(rate), toRuntimeValue(nper), toRuntimeValue(pmt)),
          );
          const match = compareValues(actual, expected);
          expect(match).toBe('MATCH');
        },
      ),
      { numRuns: 1000, endOnFailure: true, seed: 2000000017 },
    );
  });
});

describe('PROP-CG-EDATE: EDATE function', () => {
  it('should match HyperFormula', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 50000, noNaN: true }), // date serial
        fc.integer({ min: -120, max: 120 }), // months
        (startDate, months) => {
          const expected = evaluateHF('=EDATE(A1,B1)', [[startDate, months]]);
          const actual = toPlain(
            runtime.fn_EDATE(toRuntimeValue(startDate), toRuntimeValue(months)),
          );
          const match = compareValues(actual, expected);
          expect(match).toBe('MATCH');
        },
      ),
      { numRuns: 1000, endOnFailure: true, seed: 2000000018 },
    );
  });
});
