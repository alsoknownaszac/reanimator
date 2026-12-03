/**
 * TC-CG-FN-NEW: Unit tests for new batch of functions (hackathon)
 */
import { describe, it, expect } from 'vitest';

type ExcelError = '#DIV/0!' | '#N/A' | '#NAME?' | '#NULL!' | '#NUM!' | '#REF!' | '#VALUE!';
type RuntimeValue = number | string | boolean | null | { error: ExcelError };

function isError(v: RuntimeValue): v is { error: ExcelError } {
  return typeof v === 'object' && v !== null && 'error' in v;
}

function isBlank(v: RuntimeValue): v is null {
  return v === null;
}

function toNumber(v: RuntimeValue): number | { error: ExcelError } {
  if (isError(v)) return v;
  if (typeof v === 'number') return v;
  if (isBlank(v)) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (trimmed === '' || /^\s+$/.test(trimmed)) return { error: '#VALUE!' };
    if (/^0x/i.test(trimmed) || /infinity/i.test(trimmed)) return { error: '#VALUE!' };
    const n = Number(trimmed);
    if (isNaN(n)) return { error: '#VALUE!' };
    return n;
  }
  return { error: '#VALUE!' };
}

function toString(v: RuntimeValue): string | { error: ExcelError } {
  if (isError(v)) return v;
  if (typeof v === 'string') return v;
  if (isBlank(v)) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return String(v);
  return { error: '#VALUE!' };
}

function toBoolean(v: RuntimeValue): boolean | { error: ExcelError } {
  if (isError(v)) return v;
  if (typeof v === 'boolean') return v;
  if (isBlank(v)) return false;
  const n = toNumber(v);
  if (isError(n)) return n;
  return n !== 0;
}

function flattenRange(cells: RuntimeValue[][]): RuntimeValue[] {
  return cells.flat();
}

// ============================================================================
// Logical functions
// ============================================================================

function fn_OR(...args: (RuntimeValue | RuntimeValue[][])[]): RuntimeValue {
  let hasLogical = false;
  for (const arg of args) {
    if (Array.isArray(arg)) {
      for (const val of flattenRange(arg)) {
        if (isError(val)) return val;
        if (typeof val === 'boolean') {
          hasLogical = true;
          if (val) return true;
        } else if (typeof val === 'number') {
          hasLogical = true;
          if (val !== 0) return true;
        }
      }
    } else {
      if (isError(arg)) return arg;
      const b = toBoolean(arg);
      if (isError(b)) return b;
      hasLogical = true;
      if (b) return true;
    }
  }
  if (!hasLogical) return { error: '#VALUE!' };
  return false;
}

function fn_NOT(logical: RuntimeValue): RuntimeValue {
  if (isError(logical)) return logical;
  const b = toBoolean(logical);
  if (isError(b)) return b;
  return !b;
}

function fn_IFNA(value: RuntimeValue, value_if_na: RuntimeValue): RuntimeValue {
  if (isError(value) && value.error === '#N/A') return value_if_na;
  return value;
}

// ============================================================================
// IS functions
// ============================================================================

function fn_ISBLANK(value: RuntimeValue): RuntimeValue {
  return value === null;
}

function fn_ISNUMBER(value: RuntimeValue): RuntimeValue {
  return typeof value === 'number';
}

function fn_ISERROR(value: RuntimeValue): RuntimeValue {
  return isError(value);
}

function fn_ISTEXT(value: RuntimeValue): RuntimeValue {
  return typeof value === 'string';
}

function fn_ISLOGICAL(value: RuntimeValue): RuntimeValue {
  return typeof value === 'boolean';
}

function fn_ISNA(value: RuntimeValue): RuntimeValue {
  return isError(value) && value.error === '#N/A';
}

// ============================================================================
// Math functions
// ============================================================================

function fn_INT(value: RuntimeValue): RuntimeValue {
  if (isError(value)) return value;
  const n = toNumber(value);
  if (isError(n)) return n;
  return Math.floor(n);
}

function fn_MOD(number: RuntimeValue, divisor: RuntimeValue): RuntimeValue {
  if (isError(number)) return number;
  if (isError(divisor)) return divisor;
  const n = toNumber(number);
  if (isError(n)) return n;
  const d = toNumber(divisor);
  if (isError(d)) return d;
  if (d === 0) return { error: '#DIV/0!' };
  return n - d * Math.floor(n / d);
}

function fn_POWER(number: RuntimeValue, power: RuntimeValue): RuntimeValue {
  if (isError(number)) return number;
  if (isError(power)) return power;
  const base = toNumber(number);
  if (isError(base)) return base;
  const exp = toNumber(power);
  if (isError(exp)) return exp;
  const result = Math.pow(base, exp);
  if (!isFinite(result)) return { error: '#NUM!' };
  return result;
}

function fn_SQRT(number: RuntimeValue): RuntimeValue {
  if (isError(number)) return number;
  const n = toNumber(number);
  if (isError(n)) return n;
  if (n < 0) return { error: '#NUM!' };
  return Math.sqrt(n);
}

function fn_EXP(number: RuntimeValue): RuntimeValue {
  if (isError(number)) return number;
  const n = toNumber(number);
  if (isError(n)) return n;
  const result = Math.exp(n);
  if (!isFinite(result)) return { error: '#NUM!' };
  return result;
}

function fn_LN(number: RuntimeValue): RuntimeValue {
  if (isError(number)) return number;
  const n = toNumber(number);
  if (isError(n)) return n;
  if (n <= 0) return { error: '#NUM!' };
  return Math.log(n);
}

function fn_LOG(number: RuntimeValue, base: RuntimeValue = 10): RuntimeValue {
  if (isError(number)) return number;
  if (isError(base)) return base;
  const n = toNumber(number);
  if (isError(n)) return n;
  const b = toNumber(base);
  if (isError(b)) return b;
  if (n <= 0 || b <= 0 || b === 1) return { error: '#NUM!' };
  return Math.log(n) / Math.log(b);
}

function fn_LOG10(number: RuntimeValue): RuntimeValue {
  if (isError(number)) return number;
  const n = toNumber(number);
  if (isError(n)) return n;
  if (n <= 0) return { error: '#NUM!' };
  return Math.log10(n);
}

function fn_TRUNC(number: RuntimeValue, num_digits: RuntimeValue = 0): RuntimeValue {
  if (isError(number)) return number;
  if (isError(num_digits)) return num_digits;
  const n = toNumber(number);
  if (isError(n)) return n;
  const d = toNumber(num_digits);
  if (isError(d)) return d;
  const digits = Math.trunc(d);
  const multiplier = Math.pow(10, digits);
  return Math.trunc(n * multiplier) / multiplier;
}

function fn_SIGN(number: RuntimeValue): RuntimeValue {
  if (isError(number)) return number;
  const n = toNumber(number);
  if (isError(n)) return n;
  return n > 0 ? 1 : n < 0 ? -1 : 0;
}

function fn_CEILING(number: RuntimeValue, significance: RuntimeValue): RuntimeValue {
  if (isError(number)) return number;
  if (isError(significance)) return significance;
  const n = toNumber(number);
  if (isError(n)) return n;
  const s = toNumber(significance);
  if (isError(s)) return s;
  if (s === 0) return 0;
  if (n > 0 && s < 0) return { error: '#NUM!' };
  return Math.ceil(n / s) * s;
}

function fn_FLOOR(number: RuntimeValue, significance: RuntimeValue): RuntimeValue {
  if (isError(number)) return number;
  if (isError(significance)) return significance;
  const n = toNumber(number);
  if (isError(n)) return n;
  const s = toNumber(significance);
  if (isError(s)) return s;
  if (s === 0) return { error: '#DIV/0!' };
  if (n > 0 && s < 0) return { error: '#NUM!' };
  return Math.floor(n / s) * s;
}

// ============================================================================
// Text functions
// ============================================================================

function fn_MID(
  text: RuntimeValue,
  start_num: RuntimeValue,
  num_chars: RuntimeValue,
): RuntimeValue {
  if (isError(text)) return text;
  if (isError(start_num)) return start_num;
  if (isError(num_chars)) return num_chars;
  const str = toString(text);
  if (isError(str)) return str;
  const start = toNumber(start_num);
  if (isError(start)) return start;
  const len = toNumber(num_chars);
  if (isError(len)) return len;
  if (start < 1 || len < 0) return { error: '#VALUE!' };
  return str.substring(Math.floor(start) - 1, Math.floor(start) - 1 + Math.floor(len));
}

function fn_TRIM(text: RuntimeValue): RuntimeValue {
  if (isError(text)) return text;
  const str = toString(text);
  if (isError(str)) return str;
  return str.trim().replace(/\s+/g, ' ');
}

function fn_UPPER(text: RuntimeValue): RuntimeValue {
  if (isError(text)) return text;
  const str = toString(text);
  if (isError(str)) return str;
  return str.toUpperCase();
}

function fn_LOWER(text: RuntimeValue): RuntimeValue {
  if (isError(text)) return text;
  const str = toString(text);
  if (isError(str)) return str;
  return str.toLowerCase();
}

function fn_PROPER(text: RuntimeValue): RuntimeValue {
  if (isError(text)) return text;
  const str = toString(text);
  if (isError(str)) return str;
  return str.toLowerCase().replace(/(?:^|\s)\S/g, (c) => c.toUpperCase());
}

function fn_CONCATENATE(...args: RuntimeValue[]): RuntimeValue {
  let result = '';
  for (const arg of args) {
    if (isError(arg)) return arg;
    const str = toString(arg);
    if (isError(str)) return str;
    result += str;
  }
  return result;
}

function fn_SUBSTITUTE(
  text: RuntimeValue,
  old_text: RuntimeValue,
  new_text: RuntimeValue,
  instance_num?: RuntimeValue,
): RuntimeValue {
  if (isError(text)) return text;
  if (isError(old_text)) return old_text;
  if (isError(new_text)) return new_text;
  if (instance_num !== undefined && isError(instance_num)) return instance_num;
  const str = toString(text);
  if (isError(str)) return str;
  const oldStr = toString(old_text);
  if (isError(oldStr)) return oldStr;
  const newStr = toString(new_text);
  if (isError(newStr)) return newStr;
  if (oldStr === '') return str;
  if (instance_num === undefined) {
    return str.split(oldStr).join(newStr);
  }
  const inst = toNumber(instance_num);
  if (isError(inst)) return inst;
  const instInt = Math.floor(inst);
  if (instInt < 1) return { error: '#VALUE!' };
  let count = 0;
  let result = '';
  let remaining = str;
  while (remaining.length > 0) {
    const idx = remaining.indexOf(oldStr);
    if (idx === -1) {
      result += remaining;
      break;
    }
    count++;
    if (count === instInt) {
      result += remaining.substring(0, idx) + newStr + remaining.substring(idx + oldStr.length);
      break;
    } else {
      result += remaining.substring(0, idx + oldStr.length);
      remaining = remaining.substring(idx + oldStr.length);
    }
  }
  return result;
}

function fn_REPT(text: RuntimeValue, number_times: RuntimeValue): RuntimeValue {
  if (isError(text)) return text;
  if (isError(number_times)) return number_times;
  const str = toString(text);
  if (isError(str)) return str;
  const times = toNumber(number_times);
  if (isError(times)) return times;
  if (times < 0) return { error: '#VALUE!' };
  const timesInt = Math.floor(times);
  if (str.length * timesInt > 32767) return { error: '#VALUE!' };
  return str.repeat(timesInt);
}

function fn_SEARCH(
  find_text: RuntimeValue,
  within_text: RuntimeValue,
  start_num: RuntimeValue = 1,
): RuntimeValue {
  if (isError(find_text)) return find_text;
  if (isError(within_text)) return within_text;
  if (isError(start_num)) return start_num;
  const findStr = toString(find_text);
  if (isError(findStr)) return findStr;
  const withinStr = toString(within_text);
  if (isError(withinStr)) return withinStr;
  const startN = toNumber(start_num);
  if (isError(startN)) return startN;
  const startPos = Math.floor(startN);
  if (startPos < 1 || startPos > withinStr.length) return { error: '#VALUE!' };
  const index = withinStr.toLowerCase().indexOf(findStr.toLowerCase(), startPos - 1);
  if (index === -1) return { error: '#VALUE!' };
  return index + 1;
}

function fn_EXACT(text1: RuntimeValue, text2: RuntimeValue): RuntimeValue {
  if (isError(text1)) return text1;
  if (isError(text2)) return text2;
  const str1 = toString(text1);
  if (isError(str1)) return str1;
  const str2 = toString(text2);
  if (isError(str2)) return str2;
  return str1 === str2;
}

function fn_REPLACE(
  old_text: RuntimeValue,
  start_num: RuntimeValue,
  num_chars: RuntimeValue,
  new_text: RuntimeValue,
): RuntimeValue {
  if (isError(old_text)) return old_text;
  if (isError(start_num)) return start_num;
  if (isError(num_chars)) return num_chars;
  if (isError(new_text)) return new_text;
  const str = toString(old_text);
  if (isError(str)) return str;
  const start = toNumber(start_num);
  if (isError(start)) return start;
  const len = toNumber(num_chars);
  if (isError(len)) return len;
  const newStr = toString(new_text);
  if (isError(newStr)) return newStr;
  if (start < 1 || len < 0) return { error: '#VALUE!' };
  const startIdx = Math.floor(start) - 1;
  const lenInt = Math.floor(len);
  return str.substring(0, startIdx) + newStr + str.substring(startIdx + lenInt);
}

function fn_VALUE(text: RuntimeValue): RuntimeValue {
  if (isError(text)) return text;
  const str = toString(text);
  if (isError(str)) return str;
  const trimmed = str.trim();
  if (trimmed === '') return 0;
  const n = Number(trimmed);
  if (isNaN(n)) return { error: '#VALUE!' };
  return n;
}

// ============================================================================
// Count functions
// ============================================================================

function fn_COUNT(...args: (RuntimeValue | RuntimeValue[][])[]): RuntimeValue {
  let count = 0;
  for (const arg of args) {
    if (Array.isArray(arg)) {
      for (const val of flattenRange(arg)) {
        if (typeof val === 'number') count++;
      }
    } else {
      if (typeof arg === 'number') {
        count++;
      } else if (typeof arg === 'string') {
        const n = Number(arg);
        if (!isNaN(n)) count++;
      }
    }
  }
  return count;
}

function fn_COUNTA(...args: (RuntimeValue | RuntimeValue[][])[]): RuntimeValue {
  let count = 0;
  for (const arg of args) {
    if (Array.isArray(arg)) {
      for (const val of flattenRange(arg)) {
        if (val !== null) count++;
      }
    } else {
      if (arg !== null) count++;
    }
  }
  return count;
}

function fn_COUNTBLANK(range: RuntimeValue[][]): RuntimeValue {
  let count = 0;
  for (const row of range) {
    for (const val of row) {
      if (val === null || val === '') count++;
    }
  }
  return count;
}

// ============================================================================
// SUMPRODUCT
// ============================================================================

function fn_SUMPRODUCT(...arrays: RuntimeValue[][][]): RuntimeValue {
  if (arrays.length === 0) return { error: '#VALUE!' };
  const rows = arrays[0].length;
  const cols = arrays[0][0]?.length || 0;
  for (const arr of arrays) {
    if (arr.length !== rows || (arr[0]?.length || 0) !== cols) {
      return { error: '#VALUE!' };
    }
  }
  let sum = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let product = 1;
      let hasNumber = false;
      for (const arr of arrays) {
        const val = arr[r][c];
        if (isError(val)) return val;
        if (typeof val === 'number') {
          product *= val;
          hasNumber = true;
        } else if (typeof val === 'boolean') {
          product *= val ? 1 : 0;
          hasNumber = true;
        } else if (val === null || val === '') {
          product = 0;
          hasNumber = true;
        } else {
          product = 0;
          hasNumber = true;
        }
      }
      if (hasNumber) {
        sum += product;
      }
    }
  }
  return sum;
}

// ============================================================================
// Statistical functions
// ============================================================================

function fn_LARGE(array: RuntimeValue[][], k: RuntimeValue): RuntimeValue {
  if (isError(k)) return k;
  const kNum = toNumber(k);
  if (isError(kNum)) return kNum;
  const kInt = Math.floor(kNum);
  const numbers: number[] = [];
  for (const val of flattenRange(array)) {
    if (isError(val)) return val;
    if (typeof val === 'number') numbers.push(val);
  }
  if (kInt < 1 || kInt > numbers.length) return { error: '#NUM!' };
  numbers.sort((a, b) => b - a);
  return numbers[kInt - 1];
}

function fn_SMALL(array: RuntimeValue[][], k: RuntimeValue): RuntimeValue {
  if (isError(k)) return k;
  const kNum = toNumber(k);
  if (isError(kNum)) return kNum;
  const kInt = Math.floor(kNum);
  const numbers: number[] = [];
  for (const val of flattenRange(array)) {
    if (isError(val)) return val;
    if (typeof val === 'number') numbers.push(val);
  }
  if (kInt < 1 || kInt > numbers.length) return { error: '#NUM!' };
  numbers.sort((a, b) => a - b);
  return numbers[kInt - 1];
}

function fn_MEDIAN(...args: (RuntimeValue | RuntimeValue[][])[]): RuntimeValue {
  const numbers: number[] = [];
  for (const arg of args) {
    if (Array.isArray(arg)) {
      for (const val of flattenRange(arg)) {
        if (isError(val)) return val;
        if (typeof val === 'number') numbers.push(val);
      }
    } else {
      if (isError(arg)) return arg;
      const n = toNumber(arg);
      if (isError(n)) return n;
      numbers.push(n);
    }
  }
  if (numbers.length === 0) return { error: '#NUM!' };
  numbers.sort((a, b) => a - b);
  const mid = Math.floor(numbers.length / 2);
  if (numbers.length % 2 === 0) {
    return (numbers[mid - 1] + numbers[mid]) / 2;
  }
  return numbers[mid];
}

function fn_PRODUCT(...args: (RuntimeValue | RuntimeValue[][])[]): RuntimeValue {
  let product = 1;
  let hasNumber = false;
  for (const arg of args) {
    if (Array.isArray(arg)) {
      for (const val of flattenRange(arg)) {
        if (isError(val)) return val;
        if (typeof val === 'number') {
          product *= val;
          hasNumber = true;
        }
      }
    } else {
      if (isError(arg)) return arg;
      const n = toNumber(arg);
      if (isError(n)) return n;
      product *= n;
      hasNumber = true;
    }
  }
  return hasNumber ? product : 0;
}

// ============================================================================
// Lookup functions
// ============================================================================

function fn_CHOOSE(index_num: RuntimeValue, ...values: RuntimeValue[]): RuntimeValue {
  if (isError(index_num)) return index_num;
  const idx = toNumber(index_num);
  if (isError(idx)) return idx;
  const idxInt = Math.floor(idx);
  if (idxInt < 1 || idxInt > values.length) return { error: '#VALUE!' };
  return values[idxInt - 1];
}

// ============================================================================
// TESTS
// ============================================================================

describe('TC-CG-FN-NEW: New functions unit tests', () => {
  describe('OR', () => {
    it('returns TRUE if any argument is true', () => {
      expect(fn_OR(false, false, true)).toBe(true);
    });
    it('returns FALSE if all arguments are false', () => {
      expect(fn_OR(false, false)).toBe(false);
    });
    it('returns TRUE for non-zero numbers', () => {
      expect(fn_OR(0, 0, 5)).toBe(true);
    });
    it('returns #VALUE! for no logical values', () => {
      expect(fn_OR('text' as RuntimeValue)).toEqual({ error: '#VALUE!' });
    });
  });

  describe('NOT', () => {
    it('inverts TRUE to FALSE', () => {
      expect(fn_NOT(true)).toBe(false);
    });
    it('inverts FALSE to TRUE', () => {
      expect(fn_NOT(false)).toBe(true);
    });
    it('treats 0 as FALSE', () => {
      expect(fn_NOT(0)).toBe(true);
    });
    it('treats non-zero as TRUE', () => {
      expect(fn_NOT(5)).toBe(false);
    });
  });

  describe('IFNA', () => {
    it('returns replacement for #N/A', () => {
      expect(fn_IFNA({ error: '#N/A' }, 'fallback')).toBe('fallback');
    });
    it('returns original value for non-#N/A error', () => {
      expect(fn_IFNA({ error: '#VALUE!' }, 'fallback')).toEqual({ error: '#VALUE!' });
    });
    it('returns original value if not error', () => {
      expect(fn_IFNA(42, 'fallback')).toBe(42);
    });
  });

  describe('ISBLANK', () => {
    it('returns TRUE for null', () => {
      expect(fn_ISBLANK(null)).toBe(true);
    });
    it('returns FALSE for empty string', () => {
      expect(fn_ISBLANK('')).toBe(false);
    });
    it('returns FALSE for 0', () => {
      expect(fn_ISBLANK(0)).toBe(false);
    });
  });

  describe('ISNUMBER', () => {
    it('returns TRUE for numbers', () => {
      expect(fn_ISNUMBER(42)).toBe(true);
    });
    it('returns FALSE for text', () => {
      expect(fn_ISNUMBER('42')).toBe(false);
    });
    it('returns FALSE for boolean', () => {
      expect(fn_ISNUMBER(true)).toBe(false);
    });
  });

  describe('ISERROR', () => {
    it('returns TRUE for errors', () => {
      expect(fn_ISERROR({ error: '#VALUE!' })).toBe(true);
    });
    it('returns FALSE for values', () => {
      expect(fn_ISERROR(42)).toBe(false);
    });
  });

  describe('INT', () => {
    it('truncates positive numbers down', () => {
      expect(fn_INT(3.7)).toBe(3);
    });
    it('rounds negative numbers toward negative infinity', () => {
      expect(fn_INT(-3.7)).toBe(-4);
    });
    it('leaves integers unchanged', () => {
      expect(fn_INT(5)).toBe(5);
    });
  });

  describe('MOD', () => {
    it('computes remainder with same sign as divisor', () => {
      expect(fn_MOD(7, 3)).toBe(1);
    });
    it('handles negative dividend', () => {
      expect(fn_MOD(-7, 3)).toBe(2);
    });
    it('handles negative divisor', () => {
      expect(fn_MOD(7, -3)).toBe(-2);
    });
    it('returns #DIV/0! for zero divisor', () => {
      expect(fn_MOD(7, 0)).toEqual({ error: '#DIV/0!' });
    });
  });

  describe('POWER', () => {
    it('computes power', () => {
      expect(fn_POWER(2, 3)).toBe(8);
    });
    it('handles fractional exponent', () => {
      expect(fn_POWER(4, 0.5)).toBe(2);
    });
    it('returns #NUM! for overflow', () => {
      expect(fn_POWER(1e200, 10)).toEqual({ error: '#NUM!' });
    });
  });

  describe('SQRT', () => {
    it('computes square root', () => {
      expect(fn_SQRT(16)).toBe(4);
    });
    it('returns #NUM! for negative', () => {
      expect(fn_SQRT(-1)).toEqual({ error: '#NUM!' });
    });
    it('handles zero', () => {
      expect(fn_SQRT(0)).toBe(0);
    });
  });

  describe('EXP', () => {
    it('computes e^x', () => {
      expect(fn_EXP(0)).toBe(1);
      expect(fn_EXP(1)).toBeCloseTo(Math.E);
    });
  });

  describe('LN', () => {
    it('computes natural log', () => {
      expect(fn_LN(Math.E)).toBeCloseTo(1);
    });
    it('returns #NUM! for non-positive', () => {
      expect(fn_LN(0)).toEqual({ error: '#NUM!' });
      expect(fn_LN(-1)).toEqual({ error: '#NUM!' });
    });
  });

  describe('LOG', () => {
    it('computes log base 10 by default', () => {
      expect(fn_LOG(100)).toBe(2);
    });
    it('computes log with custom base', () => {
      expect(fn_LOG(8, 2)).toBe(3);
    });
  });

  describe('LOG10', () => {
    it('computes log base 10', () => {
      expect(fn_LOG10(1000)).toBe(3);
    });
  });

  describe('MID', () => {
    it('extracts substring', () => {
      expect(fn_MID('Hello World', 7, 5)).toBe('World');
    });
    it('handles start beyond string', () => {
      expect(fn_MID('Hi', 5, 2)).toBe('');
    });
    it('returns #VALUE! for invalid start', () => {
      expect(fn_MID('Hi', 0, 1)).toEqual({ error: '#VALUE!' });
    });
  });

  describe('TRIM', () => {
    it('removes leading/trailing spaces', () => {
      expect(fn_TRIM('  hello  ')).toBe('hello');
    });
    it('reduces multiple spaces to single', () => {
      expect(fn_TRIM('a   b   c')).toBe('a b c');
    });
  });

  describe('UPPER', () => {
    it('converts to uppercase', () => {
      expect(fn_UPPER('Hello')).toBe('HELLO');
    });
  });

  describe('LOWER', () => {
    it('converts to lowercase', () => {
      expect(fn_LOWER('Hello')).toBe('hello');
    });
  });

  describe('PROPER', () => {
    it('capitalizes first letter of each word', () => {
      expect(fn_PROPER('hello world')).toBe('Hello World');
    });
  });

  describe('CONCATENATE', () => {
    it('joins strings', () => {
      expect(fn_CONCATENATE('Hello', ' ', 'World')).toBe('Hello World');
    });
    it('converts numbers to strings', () => {
      expect(fn_CONCATENATE('Value: ', 42)).toBe('Value: 42');
    });
  });

  describe('SUBSTITUTE', () => {
    it('replaces all occurrences', () => {
      expect(fn_SUBSTITUTE('a-b-c', '-', '+')).toBe('a+b+c');
    });
    it('replaces specific occurrence', () => {
      expect(fn_SUBSTITUTE('a-b-c', '-', '+', 2)).toBe('a-b+c');
    });
    it('returns original if old_text not found', () => {
      expect(fn_SUBSTITUTE('abc', 'x', 'y')).toBe('abc');
    });
  });

  describe('REPT', () => {
    it('repeats text', () => {
      expect(fn_REPT('ab', 3)).toBe('ababab');
    });
    it('returns empty for zero times', () => {
      expect(fn_REPT('ab', 0)).toBe('');
    });
  });

  describe('COUNT', () => {
    it('counts numbers in range', () => {
      expect(fn_COUNT([[1, 'a', 2, null]])).toBe(2);
    });
    it('counts numeric strings as direct args', () => {
      expect(fn_COUNT('5', 'abc', 10)).toBe(2);
    });
  });

  describe('COUNTA', () => {
    it('counts non-blank cells', () => {
      expect(fn_COUNTA([[1, 'a', null, '']])).toBe(3);
    });
  });

  describe('COUNTBLANK', () => {
    it('counts blank and empty cells', () => {
      expect(fn_COUNTBLANK([[1, null, '', 'x']])).toBe(2);
    });
  });

  describe('SUMPRODUCT', () => {
    it('computes element-wise product sum', () => {
      expect(fn_SUMPRODUCT([[1, 2]], [[3, 4]])).toBe(11); // 1*3 + 2*4
    });
    it('handles multiple arrays', () => {
      expect(fn_SUMPRODUCT([[1, 2]], [[3, 4]], [[1, 1]])).toBe(11);
    });
    it('returns #VALUE! for mismatched dimensions', () => {
      expect(fn_SUMPRODUCT([[1, 2]], [[3]])).toEqual({ error: '#VALUE!' });
    });
  });

  describe('LARGE', () => {
    it('returns kth largest', () => {
      expect(fn_LARGE([[3, 1, 4, 1, 5]], 2)).toBe(4);
    });
    it('returns #NUM! for k out of range', () => {
      expect(fn_LARGE([[1, 2]], 5)).toEqual({ error: '#NUM!' });
    });
  });

  describe('SMALL', () => {
    it('returns kth smallest', () => {
      expect(fn_SMALL([[3, 1, 4, 1, 5]], 2)).toBe(1);
    });
  });

  describe('MEDIAN', () => {
    it('computes median of odd count', () => {
      expect(fn_MEDIAN([[1, 2, 3]])).toBe(2);
    });
    it('computes median of even count', () => {
      expect(fn_MEDIAN([[1, 2, 3, 4]])).toBe(2.5);
    });
  });

  describe('PRODUCT', () => {
    it('multiplies numbers', () => {
      expect(fn_PRODUCT([[2, 3, 4]])).toBe(24);
    });
  });

  describe('CHOOSE', () => {
    it('selects value by index', () => {
      expect(fn_CHOOSE(2, 'a', 'b', 'c')).toBe('b');
    });
    it('returns #VALUE! for index out of range', () => {
      expect(fn_CHOOSE(5, 'a', 'b')).toEqual({ error: '#VALUE!' });
    });
  });

  describe('TRUNC', () => {
    it('truncates to integer by default', () => {
      expect(fn_TRUNC(3.7)).toBe(3);
      expect(fn_TRUNC(-3.7)).toBe(-3);
    });
    it('truncates to specified decimals', () => {
      expect(fn_TRUNC(3.14159, 2)).toBe(3.14);
    });
  });

  describe('SIGN', () => {
    it('returns 1 for positive', () => {
      expect(fn_SIGN(5)).toBe(1);
    });
    it('returns -1 for negative', () => {
      expect(fn_SIGN(-5)).toBe(-1);
    });
    it('returns 0 for zero', () => {
      expect(fn_SIGN(0)).toBe(0);
    });
  });

  describe('CEILING', () => {
    it('rounds up to significance', () => {
      expect(fn_CEILING(2.5, 1)).toBe(3);
      expect(fn_CEILING(2.5, 0.5)).toBe(2.5);
    });
  });

  describe('FLOOR', () => {
    it('rounds down to significance', () => {
      expect(fn_FLOOR(2.5, 1)).toBe(2);
      expect(fn_FLOOR(2.7, 0.5)).toBe(2.5);
    });
  });

  describe('SEARCH', () => {
    it('finds case-insensitive', () => {
      expect(fn_SEARCH('world', 'Hello World')).toBe(7);
    });
    it('returns #VALUE! if not found', () => {
      expect(fn_SEARCH('xyz', 'Hello')).toEqual({ error: '#VALUE!' });
    });
  });

  describe('EXACT', () => {
    it('compares case-sensitive', () => {
      expect(fn_EXACT('Hello', 'Hello')).toBe(true);
      expect(fn_EXACT('Hello', 'hello')).toBe(false);
    });
  });

  describe('REPLACE', () => {
    it('replaces substring', () => {
      expect(fn_REPLACE('Hello World', 7, 5, 'There')).toBe('Hello There');
    });
  });

  describe('VALUE', () => {
    it('converts text to number', () => {
      expect(fn_VALUE('123.45')).toBe(123.45);
    });
    it('returns #VALUE! for non-numeric', () => {
      expect(fn_VALUE('abc')).toEqual({ error: '#VALUE!' });
    });
  });
});
