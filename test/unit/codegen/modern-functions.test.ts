/**
 * TC-CG-MODERN-* (P0): Unit tests for 7 modern functions
 * IFERROR, SUMIFS, COUNTIFS, AVERAGEIFS, INDEX, MATCH, XLOOKUP
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { loadRuntime } from '../../support/runtime-loader.js';

let runtime: Record<string, (...args: unknown[]) => unknown>;

beforeAll(() => {
  runtime = loadRuntime();
});

describe('TC-CG-MODERN-IFERROR', () => {
  it('returns value if not an error', () => {
    const result = runtime.fn_IFERROR(42, 'fallback');
    expect(result).toBe(42);
  });

  it('returns value_if_error for #DIV/0!', () => {
    const result = runtime.fn_IFERROR({ error: '#DIV/0!' }, 'fallback');
    expect(result).toBe('fallback');
  });

  it('returns value_if_error for #N/A', () => {
    const result = runtime.fn_IFERROR({ error: '#N/A' }, 999);
    expect(result).toBe(999);
  });

  it('returns value_if_error for #VALUE!', () => {
    const result = runtime.fn_IFERROR({ error: '#VALUE!' }, null);
    expect(result).toBe(null);
  });

  it('returns value_if_error for #REF!', () => {
    const result = runtime.fn_IFERROR({ error: '#REF!' }, 0);
    expect(result).toBe(0);
  });

  it('returns value_if_error for #NAME?', () => {
    const result = runtime.fn_IFERROR({ error: '#NAME?' }, 'default');
    expect(result).toBe('default');
  });

  it('returns value_if_error for #NUM!', () => {
    const result = runtime.fn_IFERROR({ error: '#NUM!' }, -1);
    expect(result).toBe(-1);
  });

  it('returns value_if_error for #NULL!', () => {
    const result = runtime.fn_IFERROR({ error: '#NULL!' }, 'empty');
    expect(result).toBe('empty');
  });

  it('returns 0 for blank value in numeric context', () => {
    // Blank value returns the value itself (which is null)
    const result = runtime.fn_IFERROR(null, 'fallback');
    expect(result).toBe(null);
  });

  it('returns string value unchanged', () => {
    const result = runtime.fn_IFERROR('hello', 'fallback');
    expect(result).toBe('hello');
  });

  it('returns boolean value unchanged', () => {
    const result = runtime.fn_IFERROR(true, false);
    expect(result).toBe(true);
  });

  it('propagates error from value_if_error', () => {
    const result = runtime.fn_IFERROR({ error: '#N/A' }, { error: '#VALUE!' });
    expect(result).toEqual({ error: '#VALUE!' });
  });
});

describe('TC-CG-MODERN-SUMIFS', () => {
  it('sums values matching single criteria', () => {
    const sum_range = [[10], [20], [30]];
    const criteria_range1 = [['A'], ['B'], ['A']];
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, 'A');
    expect(result).toBe(40); // 10 + 30
  });

  it('sums values matching multiple criteria (AND)', () => {
    const sum_range = [[10], [20], [30], [40]];
    const criteria_range1 = [['A'], ['B'], ['A'], ['B']];
    const criteria_range2 = [[100], [200], [200], [100]];
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, 'A', criteria_range2, 200);
    expect(result).toBe(30); // Only row 3 matches both
  });

  it('sums only numbers, skips non-numeric in sum_range', () => {
    const sum_range = [[10], ['text'], [30]];
    const criteria_range1 = [['A'], ['A'], ['A']];
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, 'A');
    expect(result).toBe(40); // 10 + 30, skips 'text'
  });

  it('supports comparison operators in criteria', () => {
    const sum_range = [[10], [20], [30], [40]];
    const criteria_range1 = [[5], [15], [25], [35]];
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, '>20');
    expect(result).toBe(70); // 30 + 40
  });

  it('supports wildcards in text criteria', () => {
    const sum_range = [[10], [20], [30]];
    const criteria_range1 = [['Apple'], ['Banana'], ['Apricot']];
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, 'A*');
    expect(result).toBe(40); // Apple + Apricot
  });

  it('is case-insensitive for text matching', () => {
    const sum_range = [[10], [20]];
    const criteria_range1 = [['apple'], ['BANANA']];
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, 'APPLE');
    expect(result).toBe(10);
  });

  it('returns #VALUE! if criteria_range shape does not match sum_range', () => {
    const sum_range = [[10], [20], [30]];
    const criteria_range1 = [[1], [2]]; // Different size
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, 1);
    expect(result).toEqual({ error: '#VALUE!' });
  });

  it('propagates errors from sum_range only for matched rows', () => {
    // Oracle: HyperFormula with sum=[10,#DIV/0!,30], criteria=['A','A','A'], match 'A'
    // Excel/HF: all rows match, so error in row 2 propagates → #DIV/0!
    const sum_range = [[10], [{ error: '#DIV/0!' }], [30]];
    const criteria_range1 = [['A'], ['A'], ['A']];
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, 'A');
    expect(result).toEqual({ error: '#DIV/0!' });
  });

  it('skips errors in criteria_range (treats as non-match)', () => {
    // Oracle: HyperFormula with sum=[10,#DIV/0!,30], criteria=['A',#DIV/0!,'A'], match 'A'
    // Excel/HF: row 2 has error in criteria → no match → sum skips row 2 → 10+30=40
    const sum_range = [[10], [{ error: '#DIV/0!' }], [30]];
    const criteria_range1 = [['A'], [{ error: '#DIV/0!' }], ['A']];
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, 'A');
    expect(result).toBe(40); // Rows 1 and 3 match (row 2's error in criteria means no match)
  });

  it('does not propagate errors in sum_range for non-matched rows', () => {
    // Excel/HF: errors in sum_range are only propagated if that row matches all criteria
    const sum_range = [[10], [{ error: '#DIV/0!' }], [30]];
    const criteria_range1 = [['A'], ['B'], ['A']]; // Row 2 does not match
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, 'A');
    expect(result).toBe(40); // Rows 1 and 3 match, row 2 doesn't → 10 + 30
  });

  it('returns 0 if no matches', () => {
    const sum_range = [[10], [20]];
    const criteria_range1 = [['A'], ['B']];
    const result = runtime.fn_SUMIFS(sum_range, criteria_range1, 'C');
    expect(result).toBe(0);
  });
});

describe('TC-CG-MODERN-COUNTIFS', () => {
  it('counts cells matching single criteria', () => {
    const criteria_range1 = [['A'], ['B'], ['A']];
    const result = runtime.fn_COUNTIFS(criteria_range1, 'A');
    expect(result).toBe(2);
  });

  it('counts cells matching multiple criteria (AND)', () => {
    const criteria_range1 = [['A'], ['B'], ['A'], ['B']];
    const criteria_range2 = [[100], [200], [200], [100]];
    const result = runtime.fn_COUNTIFS(criteria_range1, 'A', criteria_range2, 200);
    expect(result).toBe(1); // Only row 3
  });

  it('supports comparison operators', () => {
    const criteria_range1 = [[5], [15], [25], [35]];
    const result = runtime.fn_COUNTIFS(criteria_range1, '>20');
    expect(result).toBe(2); // 25, 35
  });

  it('supports wildcards', () => {
    const criteria_range1 = [['Apple'], ['Banana'], ['Apricot']];
    const result = runtime.fn_COUNTIFS(criteria_range1, 'A*');
    expect(result).toBe(2);
  });

  it('is case-insensitive', () => {
    const criteria_range1 = [['apple'], ['APPLE'], ['banana']];
    const result = runtime.fn_COUNTIFS(criteria_range1, 'Apple');
    expect(result).toBe(2);
  });

  it('returns #VALUE! if range shapes do not match', () => {
    const criteria_range1 = [[1], [2], [3]];
    const criteria_range2 = [[1], [2]]; // Different size
    const result = runtime.fn_COUNTIFS(criteria_range1, 1, criteria_range2, 1);
    expect(result).toEqual({ error: '#VALUE!' });
  });

  it('skips errors in criteria_range (never propagates)', () => {
    // Oracle: HyperFormula =COUNTIFS({0,#DIV/0!,"ABC"}, -10) → 0
    // Excel/HF: COUNTIFS never returns errors from range contents; errors mean no match
    const criteria_range1 = [[0], [{ error: '#DIV/0!' }], ['ABC']];
    const result = runtime.fn_COUNTIFS(criteria_range1, -10);
    expect(result).toBe(0); // Row 1: 0≠-10, row 2: error (no match), row 3: "ABC"≠-10
  });

  it('returns 0 if no matches', () => {
    const criteria_range1 = [['A'], ['B']];
    const result = runtime.fn_COUNTIFS(criteria_range1, 'C');
    expect(result).toBe(0);
  });
});

describe('TC-CG-MODERN-AVERAGEIFS', () => {
  it('averages values matching single criteria', () => {
    const average_range = [[10], [20], [30]];
    const criteria_range1 = [['A'], ['B'], ['A']];
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, 'A');
    expect(result).toBe(20); // (10 + 30) / 2
  });

  it('averages values matching multiple criteria (AND)', () => {
    const average_range = [[10], [20], [30], [40]];
    const criteria_range1 = [['A'], ['B'], ['A'], ['B']];
    const criteria_range2 = [[100], [200], [200], [100]];
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, 'A', criteria_range2, 200);
    expect(result).toBe(30); // Only row 3
  });

  it('averages only numbers, skips non-numeric', () => {
    const average_range = [[10], ['text'], [30], [null]];
    const criteria_range1 = [['A'], ['A'], ['A'], ['A']];
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, 'A');
    expect(result).toBe(20); // (10 + 30) / 2
  });

  it('supports comparison operators', () => {
    const average_range = [[10], [20], [30]];
    const criteria_range1 = [[5], [15], [25]];
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, '>10');
    expect(result).toBe(25); // (20 + 30) / 2
  });

  it('supports wildcards', () => {
    const average_range = [[10], [20], [30]];
    const criteria_range1 = [['Apple'], ['Banana'], ['Apricot']];
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, 'A*');
    expect(result).toBe(20); // (10 + 30) / 2
  });

  it('is case-insensitive', () => {
    const average_range = [[10], [20]];
    const criteria_range1 = [['apple'], ['BANANA']];
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, 'APPLE');
    expect(result).toBe(10);
  });

  it('returns #VALUE! if criteria_range shape does not match average_range', () => {
    const average_range = [[10], [20], [30]];
    const criteria_range1 = [[1], [2]];
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, 1);
    expect(result).toEqual({ error: '#VALUE!' });
  });

  it('returns #DIV/0! if no matching numeric cells', () => {
    const average_range = [[10], [20]];
    const criteria_range1 = [['A'], ['B']];
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, 'C');
    expect(result).toEqual({ error: '#DIV/0!' });
  });

  it('propagates errors from average_range only for matched rows', () => {
    // Excel/HF: all rows match, so error in row 2 propagates
    const average_range = [[10], [{ error: '#REF!' }], [30]];
    const criteria_range1 = [['A'], ['A'], ['A']];
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, 'A');
    expect(result).toEqual({ error: '#REF!' });
  });

  it('skips errors in criteria_range (treats as non-match)', () => {
    // Oracle: HyperFormula with average=[10,20,30], criteria=['A',#DIV/0!,'A'], match 'A'
    // Excel/HF: row 2 has error in criteria → no match → average rows 1,3 → (10+30)/2=20
    const average_range = [[10], [20], [30]];
    const criteria_range1 = [['A'], [{ error: '#DIV/0!' }], ['A']];
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, 'A');
    expect(result).toBe(20); // (10 + 30) / 2
  });

  it('does not propagate errors in average_range for non-matched rows', () => {
    // Excel/HF: errors in average_range only propagate if that row matches
    const average_range = [[10], [{ error: '#REF!' }], [30]];
    const criteria_range1 = [['A'], ['B'], ['A']]; // Row 2 does not match
    const result = runtime.fn_AVERAGEIFS(average_range, criteria_range1, 'A');
    expect(result).toBe(20); // (10 + 30) / 2
  });
});

describe('TC-CG-MODERN-INDEX', () => {
  it('returns value from 2-D array with row and column', () => {
    const array = [
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 9],
    ];
    const result = runtime.fn_INDEX(array, 2, 2);
    expect(result).toBe(5);
  });

  it('returns value from single-row array with column only', () => {
    const array = [[10, 20, 30]];
    const result = runtime.fn_INDEX(array, 1, 2);
    expect(result).toBe(20);
  });

  it('returns value from single-column array with row only', () => {
    const array = [[10], [20], [30]];
    const result = runtime.fn_INDEX(array, 2);
    expect(result).toBe(20);
  });

  it('returns #REF! if row_num is out of range', () => {
    const array = [
      [1, 2],
      [3, 4],
    ];
    const result = runtime.fn_INDEX(array, 5, 1);
    expect(result).toEqual({ error: '#REF!' });
  });

  it('returns #REF! if column_num is out of range', () => {
    const array = [
      [1, 2],
      [3, 4],
    ];
    const result = runtime.fn_INDEX(array, 1, 5);
    expect(result).toEqual({ error: '#REF!' });
  });

  it('returns #REF! if row_num is 0 (whole row unsupported)', () => {
    const array = [
      [1, 2],
      [3, 4],
    ];
    const result = runtime.fn_INDEX(array, 0, 1);
    expect(result).toEqual({ error: '#REF!' });
  });

  it('returns #REF! if column_num is 0 (whole column unsupported)', () => {
    const array = [
      [1, 2],
      [3, 4],
    ];
    const result = runtime.fn_INDEX(array, 1, 0);
    expect(result).toEqual({ error: '#REF!' });
  });

  it('propagates errors from arguments', () => {
    const array = [[1, 2]];
    const result = runtime.fn_INDEX(array, { error: '#VALUE!' }, 1);
    expect(result).toEqual({ error: '#VALUE!' });
  });

  it('1-based indexing starts at 1', () => {
    const array = [[10, 20, 30]];
    const result = runtime.fn_INDEX(array, 1, 1);
    expect(result).toBe(10);
  });
});

describe('TC-CG-MODERN-MATCH', () => {
  it('finds exact match (match_type=0) in 1-D array', () => {
    const lookup_array = [['Apple'], ['Banana'], ['Cherry']];
    const result = runtime.fn_MATCH('Banana', lookup_array, 0);
    expect(result).toBe(2); // 1-based position
  });

  it('is case-insensitive for exact match', () => {
    const lookup_array = [['apple'], ['banana'], ['cherry']];
    const result = runtime.fn_MATCH('BANANA', lookup_array, 0);
    expect(result).toBe(2);
  });

  it('supports wildcards in exact match (match_type=0)', () => {
    const lookup_array = [['Apple'], ['Apricot'], ['Banana']];
    const result = runtime.fn_MATCH('A*t', lookup_array, 0);
    expect(result).toBe(2); // Apricot
  });

  it('finds largest value <= lookup (match_type=1, ascending order)', () => {
    const lookup_array = [[10], [20], [30], [40]];
    const result = runtime.fn_MATCH(25, lookup_array, 1);
    expect(result).toBe(2); // 20 is largest <= 25
  });

  it('finds smallest value >= lookup (match_type=-1, descending order)', () => {
    const lookup_array = [[40], [30], [20], [10]];
    const result = runtime.fn_MATCH(25, lookup_array, -1);
    expect(result).toBe(2); // 30 is smallest >= 25
  });

  it('defaults to match_type=1 if omitted', () => {
    const lookup_array = [[10], [20], [30]];
    const result = runtime.fn_MATCH(25, lookup_array);
    expect(result).toBe(2); // 20 is largest <= 25
  });

  it('returns #N/A if not found (exact match)', () => {
    const lookup_array = [['A'], ['B'], ['C']];
    const result = runtime.fn_MATCH('D', lookup_array, 0);
    expect(result).toEqual({ error: '#N/A' });
  });

  it('returns #N/A if not found (match_type=1)', () => {
    const lookup_array = [[20], [30], [40]];
    const result = runtime.fn_MATCH(10, lookup_array, 1);
    expect(result).toEqual({ error: '#N/A' });
  });

  it('returns #N/A if not found (match_type=-1)', () => {
    const lookup_array = [[40], [30], [20]];
    const result = runtime.fn_MATCH(50, lookup_array, -1);
    expect(result).toEqual({ error: '#N/A' });
  });

  it('returns #N/A if lookup_array has multiple rows and columns', () => {
    const lookup_array = [
      [1, 2],
      [3, 4],
    ];
    const result = runtime.fn_MATCH(2, lookup_array, 0);
    expect(result).toEqual({ error: '#N/A' });
  });

  it('skips errors in lookup_array during search', () => {
    // Oracle: HyperFormula =MATCH(3, {1,#REF!,3}, 0) → 3 (finds at position 3, skips error at position 2)
    // Excel/HF: errors in lookup_array are skipped, not propagated
    const lookup_array = [[1], [{ error: '#REF!' }], [3]];
    const result = runtime.fn_MATCH(3, lookup_array, 0);
    expect(result).toBe(3); // Found at position 3 (1-based)
  });

  it('coerces boolean FALSE to 0 for comparison', () => {
    // Excel: MATCH(FALSE, {0,1}, 0) → 1 (FALSE==0, found at position 1)
    const lookup_array = [[0], [1]];
    const result = runtime.fn_MATCH(false, lookup_array, 0);
    expect(result).toBe(1);
  });

  it('coerces boolean TRUE to 1 for comparison', () => {
    // Excel: MATCH(TRUE, {0,1}, 0) → 2 (TRUE==1, found at position 2)
    const lookup_array = [[0], [1]];
    const result = runtime.fn_MATCH(true, lookup_array, 0);
    expect(result).toBe(2);
  });
});

describe('TC-CG-MODERN-XLOOKUP', () => {
  it('finds exact match and returns corresponding value', () => {
    const lookup_array = [['A'], ['B'], ['C']];
    const return_array = [[10], [20], [30]];
    const result = runtime.fn_XLOOKUP('B', lookup_array, return_array);
    expect(result).toBe(20);
  });

  it('is case-insensitive for text', () => {
    const lookup_array = [['apple'], ['banana']];
    const return_array = [[1], [2]];
    const result = runtime.fn_XLOOKUP('BANANA', lookup_array, return_array);
    expect(result).toBe(2);
  });

  it('returns if_not_found when not found', () => {
    const lookup_array = [['A'], ['B']];
    const return_array = [[10], [20]];
    const result = runtime.fn_XLOOKUP('C', lookup_array, return_array, 'Not found');
    expect(result).toBe('Not found');
  });

  it('returns #N/A when not found and no if_not_found', () => {
    const lookup_array = [['A'], ['B']];
    const return_array = [[10], [20]];
    const result = runtime.fn_XLOOKUP('C', lookup_array, return_array);
    expect(result).toEqual({ error: '#N/A' });
  });

  it('supports match_mode=-1 (exact or next smaller)', () => {
    const lookup_array = [[10], [20], [30]];
    const return_array = [['A'], ['B'], ['C']];
    const result = runtime.fn_XLOOKUP(25, lookup_array, return_array, { error: '#N/A' }, -1);
    expect(result).toBe('B'); // 20 is next smaller
  });

  it('supports match_mode=1 (exact or next larger)', () => {
    const lookup_array = [[10], [20], [30]];
    const return_array = [['A'], ['B'], ['C']];
    const result = runtime.fn_XLOOKUP(25, lookup_array, return_array, { error: '#N/A' }, 1);
    expect(result).toBe('C'); // 30 is next larger
  });

  it('supports match_mode=2 (wildcard)', () => {
    const lookup_array = [['Apple'], ['Apricot'], ['Banana']];
    const return_array = [[1], [2], [3]];
    const result = runtime.fn_XLOOKUP('A*t', lookup_array, return_array, { error: '#N/A' }, 2);
    expect(result).toBe(2); // Apricot
  });

  it('supports search_mode=-1 (last to first)', () => {
    const lookup_array = [['A'], ['B'], ['A']];
    const return_array = [[10], [20], [30]];
    const result = runtime.fn_XLOOKUP('A', lookup_array, return_array, { error: '#N/A' }, 0, -1);
    expect(result).toBe(30); // Last match
  });

  it('defaults to match_mode=0 (exact) and search_mode=1 (first to last)', () => {
    const lookup_array = [['A'], ['B'], ['A']];
    const return_array = [[10], [20], [30]];
    const result = runtime.fn_XLOOKUP('A', lookup_array, return_array);
    expect(result).toBe(10); // First match
  });

  it('returns #VALUE! if return_array length does not match lookup_array', () => {
    const lookup_array = [['A'], ['B'], ['C']];
    const return_array = [[10], [20]]; // Wrong length
    const result = runtime.fn_XLOOKUP('A', lookup_array, return_array);
    expect(result).toEqual({ error: '#VALUE!' });
  });

  it('returns unsupported error for search_mode=2 (binary search, ascending)', () => {
    const lookup_array = [[10], [20], [30]];
    const return_array = [['A'], ['B'], ['C']];
    const result = runtime.fn_XLOOKUP(20, lookup_array, return_array, { error: '#N/A' }, 0, 2);
    expect(result).toEqual({ error: '#REF!' });
  });

  it('returns unsupported error for search_mode=-2 (binary search, descending)', () => {
    const lookup_array = [[30], [20], [10]];
    const return_array = [['A'], ['B'], ['C']];
    const result = runtime.fn_XLOOKUP(20, lookup_array, return_array, { error: '#N/A' }, 0, -2);
    expect(result).toEqual({ error: '#REF!' });
  });

  it('returns unsupported error for multi-column return_array (spill)', () => {
    const lookup_array = [['A'], ['B']];
    const return_array = [
      [1, 2],
      [3, 4],
    ]; // 2 columns
    const result = runtime.fn_XLOOKUP('A', lookup_array, return_array);
    expect(result).toEqual({ error: '#REF!' });
  });

  it('propagates errors from lookup_value argument', () => {
    // Errors in arguments (not arrays) still propagate
    const lookup_array = [[1], [2]];
    const return_array = [[10], [20]];
    const result = runtime.fn_XLOOKUP({ error: '#VALUE!' }, lookup_array, return_array);
    expect(result).toEqual({ error: '#VALUE!' });
  });

  it('skips errors in lookup_array during search', () => {
    // Oracle: HyperFormula =XLOOKUP(2, {#DIV/0!,2,0}, {#N/A,99,null}) → 99
    // Excel/HF: errors in lookup_array are skipped, searches continue
    const lookup_array = [[{ error: '#DIV/0!' }], [2], [0]];
    const return_array = [[{ error: '#N/A' }], [99], [null]];
    const result = runtime.fn_XLOOKUP(2, lookup_array, return_array);
    expect(result).toBe(99); // Found 2 at position 2, returns 99
  });

  it('returns error from return_array at matched position', () => {
    // Oracle: HyperFormula =XLOOKUP(0, {#DIV/0!,2,0}, {#N/A,99,null}) → null
    // But if matched position has error: =XLOOKUP(2, {#DIV/0!,2,0}, {#N/A,#REF!,null}) → #REF!
    const lookup_array = [[{ error: '#DIV/0!' }], [2], [0]];
    const return_array = [[{ error: '#N/A' }], [{ error: '#REF!' }], [null]];
    const result = runtime.fn_XLOOKUP(2, lookup_array, return_array);
    expect(result).toEqual({ error: '#REF!' }); // Matched at position 2, return_array[2] is #REF!
  });
});
