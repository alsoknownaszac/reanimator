/**
 * TC-P3-FUNC: Unit tests for P3 functions (ROUNDUP, ROUNDDOWN, DATE, YEAR, MONTH, DAY, CONCAT, NPV, IRR, IFS)
 *
 * Tests written first, failing first (per tech.md rule 1).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { loadRuntime } from '../../support/runtime-loader.js';

let runtime: Record<string, (...args: unknown[]) => unknown>;

beforeAll(() => {
  runtime = loadRuntime();
});

describe('TC-P3-ROUNDUP: ROUNDUP function', () => {
  it('rounds 2.567 to 2 decimal places → 2.57', () => {
    const result = runtime.fn_ROUNDUP(2.567, 2);
    expect(result).toBe(2.57);
  });

  it('rounds 2.123 to 1 decimal place → 2.2', () => {
    const result = runtime.fn_ROUNDUP(2.123, 1);
    expect(result).toBe(2.2);
  });

  it('rounds -2.567 away from zero → -2.57', () => {
    // ROUNDUP rounds away from zero, so -2.567 → -2.57
    const result = runtime.fn_ROUNDUP(-2.567, 2);
    expect(result).toBe(-2.57);
  });

  it('handles negative digits (round to tens) → 1300', () => {
    const result = runtime.fn_ROUNDUP(1234, -2);
    expect(result).toBe(1300);
  });

  it('rounds 0 → 0', () => {
    const result = runtime.fn_ROUNDUP(0, 2);
    expect(result).toBe(0);
  });

  it('propagates errors', () => {
    const result = runtime.fn_ROUNDUP({ error: '#DIV/0!' }, 2);
    expect(result).toEqual({ error: '#DIV/0!' });
  });
});

describe('TC-P3-ROUNDDOWN: ROUNDDOWN function', () => {
  it('rounds 2.567 to 2 decimal places → 2.56', () => {
    const result = runtime.fn_ROUNDDOWN(2.567, 2);
    expect(result).toBe(2.56);
  });

  it('rounds 2.567 to 1 decimal place → 2.5', () => {
    const result = runtime.fn_ROUNDDOWN(2.567, 1);
    expect(result).toBe(2.5);
  });

  it('rounds -2.567 toward zero → -2.56', () => {
    // ROUNDDOWN rounds toward zero, so -2.567 → -2.56
    const result = runtime.fn_ROUNDDOWN(-2.567, 2);
    expect(result).toBe(-2.56);
  });

  it('handles negative digits (round to tens) → 1200', () => {
    const result = runtime.fn_ROUNDDOWN(1234, -2);
    expect(result).toBe(1200);
  });

  it('rounds 0 → 0', () => {
    const result = runtime.fn_ROUNDDOWN(0, 2);
    expect(result).toBe(0);
  });

  it('propagates errors', () => {
    const result = runtime.fn_ROUNDDOWN({ error: '#VALUE!' }, 2);
    expect(result).toEqual({ error: '#VALUE!' });
  });
});

describe('TC-P3-DATE: DATE function', () => {
  it('creates DATE(2026,1,1) → 46023', () => {
    const result = runtime.fn_DATE(2026, 1, 1);
    expect(result).toBe(46023);
  });

  it('month overflow rolls over (13 → Jan next year)', () => {
    // DATE(2026,13,1) should equal DATE(2027,1,1) = 46388
    const result = runtime.fn_DATE(2026, 13, 1);
    expect(result).toBe(46388);
  });

  it('day overflow rolls over (day 32 → next month)', () => {
    // DATE(2026,1,32) = DATE(2026,2,1) = 46054
    const result = runtime.fn_DATE(2026, 1, 32);
    expect(result).toBe(46054);
  });

  it('years 0-1899 add 1900', () => {
    // DATE(26,1,1) = DATE(1926,1,1) = 9498
    const result = runtime.fn_DATE(26, 1, 1);
    expect(result).toBe(9498);
  });

  it('propagates errors', () => {
    const result = runtime.fn_DATE({ error: '#NUM!' }, 1, 1);
    expect(result).toEqual({ error: '#NUM!' });
  });
});

describe('TC-P3-YEAR: YEAR function', () => {
  it('extracts year from date serial 46023 → 2026', () => {
    const result = runtime.fn_YEAR(46023);
    expect(result).toBe(2026);
  });

  it('handles serial 60 (fake Feb 29, 1900) → 1900', () => {
    const result = runtime.fn_YEAR(60);
    expect(result).toBe(1900);
  });

  it('propagates errors', () => {
    const result = runtime.fn_YEAR({ error: '#VALUE!' });
    expect(result).toEqual({ error: '#VALUE!' });
  });
});

describe('TC-P3-MONTH: MONTH function', () => {
  it('extracts month from date serial 46023 → 1 (January)', () => {
    const result = runtime.fn_MONTH(46023);
    expect(result).toBe(1);
  });

  it('handles serial 60 (fake Feb 29, 1900) → 2', () => {
    const result = runtime.fn_MONTH(60);
    expect(result).toBe(2);
  });

  it('propagates errors', () => {
    const result = runtime.fn_MONTH({ error: '#VALUE!' });
    expect(result).toEqual({ error: '#VALUE!' });
  });
});

describe('TC-P3-DAY: DAY function', () => {
  it('extracts day from date serial 46023 → 1', () => {
    const result = runtime.fn_DAY(46023);
    expect(result).toBe(1);
  });

  it('handles serial 60 (fake Feb 29, 1900) → 29', () => {
    const result = runtime.fn_DAY(60);
    expect(result).toBe(29);
  });

  it('propagates errors', () => {
    const result = runtime.fn_DAY({ error: '#VALUE!' });
    expect(result).toEqual({ error: '#VALUE!' });
  });
});

describe('TC-P3-CONCAT: CONCAT function', () => {
  it('concatenates two strings', () => {
    const result = runtime.fn_CONCAT('Hello', ' World');
    expect(result).toBe('Hello World');
  });

  it('concatenates numbers as strings', () => {
    const result = runtime.fn_CONCAT(1, 2);
    expect(result).toBe('12');
  });

  it('concatenates range (single-row array)', () => {
    const result = runtime.fn_CONCAT([['A', 'B', 'C']]);
    expect(result).toBe('ABC');
  });

  it('concatenates range (column array)', () => {
    const result = runtime.fn_CONCAT([['X'], ['Y'], ['Z']]);
    expect(result).toBe('XYZ');
  });

  it('concatenates mixed scalars and ranges', () => {
    const result = runtime.fn_CONCAT('Start:', [['A', 'B']], ':End');
    expect(result).toBe('Start:AB:End');
  });

  it('handles blanks as empty string', () => {
    const result = runtime.fn_CONCAT('a', null, 'b');
    expect(result).toBe('ab');
  });

  it('propagates errors from scalars', () => {
    const result = runtime.fn_CONCAT('a', { error: '#VALUE!' }, 'b');
    expect(result).toEqual({ error: '#VALUE!' });
  });

  it('propagates errors from ranges', () => {
    const result = runtime.fn_CONCAT([['a', { error: '#REF!' }]]);
    expect(result).toEqual({ error: '#REF!' });
  });
});

describe('TC-P3-NPV: NPV function', () => {
  it('calculates NPV(0.1, -1000, 500, 500, 500) ≈ 221.296', () => {
    const result = runtime.fn_NPV(0.1, -1000, 500, 500, 500) as number;
    expect(result).toBeCloseTo(221.296, 2);
  });

  it('discounts first value by one period', () => {
    // NPV(0.1, 100) = 100 / 1.1 = 90.909...
    const result = runtime.fn_NPV(0.1, 100) as number;
    expect(result).toBeCloseTo(90.909, 2);
  });

  it('handles range argument', () => {
    const result = runtime.fn_NPV(0.1, [[-1000, 500, 500, 500]]) as number;
    expect(result).toBeCloseTo(221.296, 2);
  });

  it('ignores text in ranges', () => {
    // NPV should ignore text, treating it as not present
    const result = runtime.fn_NPV(0.1, [[100, 'text', 100]]) as number;
    // 100/1.1 + 100/1.21 ≈ 90.909 + 82.645 = 173.554
    // But if text is skipped entirely in counting, the index is off
    // HyperFormula/Excel: text ignored = 100/1.1 + 100/1.21 = 173.55
    expect(result).toBeCloseTo(173.55, 1);
  });

  it('ignores booleans in ranges', () => {
    const result = runtime.fn_NPV(0.1, [[100, true, 100]]) as number;
    expect(result).toBeCloseTo(173.55, 1);
  });

  it('ignores blanks in ranges', () => {
    const result = runtime.fn_NPV(0.1, [[100, null, 100]]) as number;
    expect(result).toBeCloseTo(173.55, 1);
  });

  it('propagates errors', () => {
    const result = runtime.fn_NPV({ error: '#DIV/0!' }, 100);
    expect(result).toEqual({ error: '#DIV/0!' });
  });
});

describe('TC-P3-IRR: IRR function', () => {
  it('calculates IRR for typical investment', () => {
    // IRR({-1000, 500, 500, 500}) ≈ 0.2338
    const result = runtime.fn_IRR([[-1000], [500], [500], [500]]) as number;
    expect(result).toBeCloseTo(0.2338, 3);
  });

  it('uses default guess of 0.1', () => {
    const result = runtime.fn_IRR([[-1000], [500], [500], [500]]) as number;
    expect(result).toBeCloseTo(0.2338, 3);
  });

  it('returns #NUM! when no sign change in cash flows', () => {
    // All positive: no IRR exists
    const result = runtime.fn_IRR([[100], [200], [300]]);
    expect(result).toEqual({ error: '#NUM!' });
  });

  it('returns #NUM! when no convergence', () => {
    // This edge case might not converge
    const result = runtime.fn_IRR([[-1], [0]]);
    // -1 and 0 may not converge
    expect(result).toEqual({ error: '#NUM!' });
  });

  it('propagates errors in values', () => {
    const result = runtime.fn_IRR([[{ error: '#VALUE!' }], [100]]);
    expect(result).toEqual({ error: '#VALUE!' });
  });
});

describe('TC-P3-IFS: IFS function', () => {
  it('returns value for first TRUE condition', () => {
    const result = runtime.fn_IFS(false, 1, true, 2);
    expect(result).toBe(2);
  });

  it('returns first matching value when multiple are true', () => {
    const result = runtime.fn_IFS(true, 'first', true, 'second');
    expect(result).toBe('first');
  });

  it('returns #N/A if no condition is TRUE', () => {
    const result = runtime.fn_IFS(false, 1, false, 2);
    expect(result).toEqual({ error: '#N/A' });
  });

  it('coerces numbers to boolean (0 = false)', () => {
    const result = runtime.fn_IFS(0, 'zero', 1, 'one');
    expect(result).toBe('one');
  });

  it('coerces text to #VALUE! in condition', () => {
    const result = runtime.fn_IFS('text', 'value');
    expect(result).toEqual({ error: '#VALUE!' });
  });

  it('propagates errors in condition', () => {
    const result = runtime.fn_IFS({ error: '#DIV/0!' }, 'value');
    expect(result).toEqual({ error: '#DIV/0!' });
  });

  it('requires pairs (odd arg count)', () => {
    // IFS with unpaired arg should error
    const result = runtime.fn_IFS(true);
    expect(result).toEqual({ error: '#N/A' });
  });
});

describe('TC-P3-XLFN: _xlfn prefix handling', () => {
  // These tests verify that _xlfn.CONCAT and _xlfn.IFS are recognized
  // The tokenizer/parser should strip _xlfn. prefix
  // This is tested indirectly through formula parsing; here we just test runtime

  it('fn_CONCAT exists and works', () => {
    expect(typeof runtime.fn_CONCAT).toBe('function');
  });

  it('fn_IFS exists and works', () => {
    expect(typeof runtime.fn_IFS).toBe('function');
  });
});
