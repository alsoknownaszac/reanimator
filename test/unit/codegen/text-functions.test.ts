/**
 * TC-CG-FN-09..12: Text function unit tests
 */
import { describe, it, expect } from 'vitest';

type ExcelError =
  | '#DIV/0!'
  | '#N/A'
  | '#NAME?'
  | '#NULL!'
  | '#NUM!'
  | '#REF!'
  | '#VALUE!';

type RuntimeValue = number | string | boolean | null | { error: ExcelError };

function isError(v: RuntimeValue): v is { error: ExcelError } {
  return typeof v === 'object' && v !== null && 'error' in v;
}

function toString(v: RuntimeValue): string | { error: ExcelError } {
  if (isError(v)) return v;
  if (typeof v === 'string') return v;
  if (v === null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') {
    // Simplified numberToText for testing
    return String(v);
  }
  return { error: '#VALUE!' };
}

function toNumber(v: RuntimeValue): number | { error: ExcelError } {
  if (isError(v)) return v;
  if (typeof v === 'number') return v;
  if (v === null) return 0;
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

function fn_LEFT(text: RuntimeValue, num_chars: RuntimeValue = 1): RuntimeValue {
  if (isError(text)) return text;
  if (isError(num_chars)) return num_chars;

  const str = toString(text);
  if (isError(str)) return str;

  const n = toNumber(num_chars);
  if (isError(n)) return n;

  if (n < 0) return { error: '#VALUE!' };

  return str.substring(0, Math.floor(n));
}

function fn_RIGHT(text: RuntimeValue, num_chars: RuntimeValue = 1): RuntimeValue {
  if (isError(text)) return text;
  if (isError(num_chars)) return num_chars;

  const str = toString(text);
  if (isError(str)) return str;

  const n = toNumber(num_chars);
  if (isError(n)) return n;

  if (n < 0) return { error: '#VALUE!' };

  const len = str.length;
  return str.substring(Math.max(0, len - Math.floor(n)));
}

function fn_LEN(text: RuntimeValue): RuntimeValue {
  if (isError(text)) return text;

  const str = toString(text);
  if (isError(str)) return str;

  return str.length;
}

function fn_FIND(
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

  // FIND is case-sensitive, 1-based index
  const index = withinStr.indexOf(findStr, startPos - 1);

  if (index === -1) return { error: '#VALUE!' };

  return index + 1; // Convert to 1-based
}

describe('TC-CG-FN-09: fn_LEFT', () => {
  it('should extract left characters', () => {
    expect(fn_LEFT('Hello', 3)).toBe('Hel');
  });

  it('should default to 1 character', () => {
    expect(fn_LEFT('Hello')).toBe('H');
  });

  it('should handle negative num_chars', () => {
    const result = fn_LEFT('Hello', -1);
    expect(isError(result) && result.error).toBe('#VALUE!');
  });

  it('should handle blank text', () => {
    expect(fn_LEFT(null, 3)).toBe('');
  });

  it('should coerce numbers to text', () => {
    expect(fn_LEFT(123, 2)).toBe('12');
  });
});

describe('TC-CG-FN-10: fn_RIGHT', () => {
  it('should extract right characters', () => {
    expect(fn_RIGHT('Hello', 3)).toBe('llo');
  });

  it('should default to 1 character', () => {
    expect(fn_RIGHT('Hello')).toBe('o');
  });

  it('should handle negative num_chars', () => {
    const result = fn_RIGHT('Hello', -1);
    expect(isError(result) && result.error).toBe('#VALUE!');
  });
});

describe('TC-CG-FN-11: fn_LEN', () => {
  it('should return length of text', () => {
    expect(fn_LEN('Hello')).toBe(5);
  });

  it('should return 0 for blank', () => {
    expect(fn_LEN(null)).toBe(0);
  });

  it('should handle numbers', () => {
    expect(fn_LEN(123)).toBe(3);
  });
});

describe('TC-CG-FN-12: fn_FIND', () => {
  it('should find text (case-sensitive)', () => {
    expect(fn_FIND('lo', 'Hello')).toBe(4);
  });

  it('should be case-sensitive', () => {
    const result = fn_FIND('hello', 'Hello');
    expect(isError(result) && result.error).toBe('#VALUE!');
  });

  it('should handle start_num', () => {
    expect(fn_FIND('l', 'Hello', 4)).toBe(4);
  });

  it('should return #VALUE! if not found', () => {
    const result = fn_FIND('xyz', 'Hello');
    expect(isError(result) && result.error).toBe('#VALUE!');
  });

  it('should return #VALUE! if start_num is out of range', () => {
    const result = fn_FIND('H', 'Hello', 10);
    expect(isError(result) && result.error).toBe('#VALUE!');
  });
});
