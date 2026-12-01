/**
 * Runtime helper templates (emitted into generated code)
 *
 * LICENSING NOTE: These helpers are implemented from Excel's documented behaviour.
 * Do NOT copy HyperFormula source (GPLv3) into this file or generated output.
 * HyperFormula is used only as the test oracle.
 */

export const TYPE_DEFINITIONS = `
type ExcelError =
  | '#DIV/0!'
  | '#N/A'
  | '#NAME?'
  | '#NULL!'
  | '#NUM!'
  | '#REF!'
  | '#VALUE!';

type RuntimeValue = number | string | boolean | null | { error: ExcelError };
`.trim();

export const HELPER_FUNCTIONS = `
// ============================================================================
// Plain value conversion (for compute() output)
// ============================================================================

function toPlainValue(v: RuntimeValue): number | string | boolean | null | { error: ExcelError } {
  if (v === null) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'object' && 'error' in v) return { error: v.error };
  return null;
}

// ============================================================================
// Type guards and coercion
// ============================================================================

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
    if (trimmed === '' || /^\\s+$/.test(trimmed)) return { error: '#VALUE!' };
    // Reject hex, Infinity, etc.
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
  if (typeof v === 'number') return numberToText(v);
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

function numberToText(n: number): string {
  if (!isFinite(n)) return String(n);
  
  const absN = Math.abs(n);
  
  // Use exponent for |v| outside [1e-9, 1e15)
  if (absN !== 0 && (absN < 1e-9 || absN >= 1e15)) {
    return n.toPrecision(15);
  }
  
  // Up to 15 significant digits, no trailing zeros
  const str = Number(n.toPrecision(15)).toString();
  
  // Remove trailing zeros after decimal point
  if (str.includes('.')) {
    return str.replace(/\\.?0+$/, '');
  }
  
  return str;
}

// ============================================================================
// Comparison (corrected Excel semantics)
// Type precedence: number < text < boolean
// Blank takes the type of the other operand
// Text comparison is case-insensitive
// ============================================================================

function compare(left: RuntimeValue, right: RuntimeValue): number | { error: ExcelError } {
  if (isError(left)) return left;
  if (isError(right)) return right;
  
  // Handle blanks: take the type of the other operand
  if (isBlank(left) && isBlank(right)) return 0; // both blank → equal
  if (isBlank(left)) {
    if (typeof right === 'number') return compare(0, right);
    if (typeof right === 'string') return compare('', right);
    if (typeof right === 'boolean') return compare(false, right);
  }
  if (isBlank(right)) {
    if (typeof left === 'number') return compare(left, 0);
    if (typeof left === 'string') return compare(left, '');
    if (typeof left === 'boolean') return compare(left, false);
  }
  
  const leftType = typeof left;
  const rightType = typeof right;
  
  // Different types: compare by precedence (number < text < boolean)
  if (leftType !== rightType) {
    const precedence: Record<string, number> = { number: 0, string: 1, boolean: 2 };
    const leftP = precedence[leftType] ?? 999;
    const rightP = precedence[rightType] ?? 999;
    return leftP < rightP ? -1 : leftP > rightP ? 1 : 0;
  }
  
  // Same type comparisons
  if (typeof left === 'number' && typeof right === 'number') {
    return left < right ? -1 : left > right ? 1 : 0;
  }
  
  if (typeof left === 'string' && typeof right === 'string') {
    // Case-insensitive comparison
    const l = left.toLowerCase();
    const r = right.toLowerCase();
    return l < r ? -1 : l > r ? 1 : 0;
  }
  
  if (typeof left === 'boolean' && typeof right === 'boolean') {
    // FALSE < TRUE
    return left === right ? 0 : left ? 1 : -1;
  }
  
  return 0;
}

// ============================================================================
// Arithmetic operators
// ============================================================================

function op_add(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  if (isError(left)) return left;
  if (isError(right)) return right;
  const l = toNumber(left);
  if (isError(l)) return l;
  const r = toNumber(right);
  if (isError(r)) return r;
  const result = l + r;
  if (!isFinite(result)) return { error: '#NUM!' };
  return result;
}

function op_subtract(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  if (isError(left)) return left;
  if (isError(right)) return right;
  const l = toNumber(left);
  if (isError(l)) return l;
  const r = toNumber(right);
  if (isError(r)) return r;
  const result = l - r;
  if (!isFinite(result)) return { error: '#NUM!' };
  return result;
}

function op_multiply(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  if (isError(left)) return left;
  if (isError(right)) return right;
  const l = toNumber(left);
  if (isError(l)) return l;
  const r = toNumber(right);
  if (isError(r)) return r;
  const result = l * r;
  // Check for overflow/underflow (NaN or Infinity, but not from divide-by-zero)
  if (!isFinite(result)) return { error: '#NUM!' };
  return result;
}

function op_divide(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  if (isError(left)) return left;
  if (isError(right)) return right;
  const l = toNumber(left);
  if (isError(l)) return l;
  const r = toNumber(right);
  if (isError(r)) return r;
  if (r === 0) return { error: '#DIV/0!' };
  return l / r;
}

function op_power(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  if (isError(left)) return left;
  if (isError(right)) return right;
  const l = toNumber(left);
  if (isError(l)) return l;
  const r = toNumber(right);
  if (isError(r)) return r;
  const result = Math.pow(l, r);
  if (!isFinite(result)) return { error: '#NUM!' };
  return result;
}

function op_concat(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  if (isError(left)) return left;
  if (isError(right)) return right;
  const l = toString(left);
  if (isError(l)) return l;
  const r = toString(right);
  if (isError(r)) return r;
  return l + r;
}

function op_unary_plus(operand: RuntimeValue): RuntimeValue {
  // Excel: unary + is a no-op, except empty cells evaluate to 0
  // +FALSE → FALSE, +"abc" → "abc", +5 → 5, +error → error
  // Special case: if operand is blank (null), it came from an empty cell → 0
  if (isBlank(operand)) return 0;
  return operand;
}

function op_unary_minus(operand: RuntimeValue): RuntimeValue {
  // Excel: unary - coerces to number
  // −FALSE → 0, −TRUE → −1, −"3" → −3, −"abc" → #VALUE!, −blank → 0
  if (isError(operand)) return operand;
  const n = toNumber(operand);
  if (isError(n)) return n;
  // Normalize -0 to 0
  return n === 0 ? 0 : -n;
}

function op_percent(operand: RuntimeValue): RuntimeValue {
  if (isError(operand)) return operand;
  const n = toNumber(operand);
  if (isError(n)) return n;
  return n / 100;
}

// ============================================================================
// Comparison operators
// ============================================================================

function op_eq(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  const cmp = compare(left, right);
  if (isError(cmp)) return cmp;
  return cmp === 0;
}

function op_ne(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  const cmp = compare(left, right);
  if (isError(cmp)) return cmp;
  return cmp !== 0;
}

function op_lt(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  const cmp = compare(left, right);
  if (isError(cmp)) return cmp;
  return cmp < 0;
}

function op_gt(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  const cmp = compare(left, right);
  if (isError(cmp)) return cmp;
  return cmp > 0;
}

function op_le(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  const cmp = compare(left, right);
  if (isError(cmp)) return cmp;
  return cmp <= 0;
}

function op_ge(left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  const cmp = compare(left, right);
  if (isError(cmp)) return cmp;
  return cmp >= 0;
}

// ============================================================================
// Range helper: flatten range to array
// ============================================================================

function flattenRange(cells: RuntimeValue[][]): RuntimeValue[] {
  return cells.flat();
}

// ============================================================================
// Functions: Group A (SUM, IF, ROUND, ABS, MIN, MAX, AVERAGE, AND)
// ============================================================================

function fn_SUM(...args: (RuntimeValue | RuntimeValue[][])[]): RuntimeValue {
  let sum = 0;
  
  for (const arg of args) {
    if (Array.isArray(arg)) {
      // It's a range
      for (const val of flattenRange(arg)) {
        if (isError(val)) return val;
        if (typeof val === 'number') {
          sum += val;
        }
        // Skip text, booleans, blanks in ranges
      }
    } else {
      // It's a direct argument - coerce
      if (isError(arg)) return arg;
      const n = toNumber(arg);
      if (isError(n)) return n;
      sum += n;
    }
  }
  
  return sum;
}

function fn_IF(condition: RuntimeValue, trueValue: RuntimeValue, falseValue: RuntimeValue): RuntimeValue {
  if (isError(condition)) return condition;
  const cond = toBoolean(condition);
  if (isError(cond)) return cond;
  return cond ? trueValue : falseValue;
}

function fn_ROUND(value: RuntimeValue, digits: RuntimeValue): RuntimeValue {
  if (isError(value)) return value;
  if (isError(digits)) return digits;
  
  const v = toNumber(value);
  if (isError(v)) return v;
  const d = toNumber(digits);
  if (isError(d)) return d;
  
  // Truncate digits toward zero
  const digitsInt = d >= 0 ? Math.floor(d) : Math.ceil(d);
  
  // Excel's 15-significant-digit behaviour
  const multiplier = Math.pow(10, digitsInt);
  const sign = v >= 0 ? 1 : -1;
  
  // Apply 15-digit precision
  const scaled = Number((Math.abs(v) * multiplier).toPrecision(15));
  
  // Round half away from zero
  const rounded = sign * Math.round(scaled) / multiplier;
  
  return rounded;
}

function fn_ABS(value: RuntimeValue): RuntimeValue {
  if (isError(value)) return value;
  const n = toNumber(value);
  if (isError(n)) return n;
  return Math.abs(n);
}

function fn_MIN(...args: (RuntimeValue | RuntimeValue[][])[]): RuntimeValue {
  let min = Infinity;
  let hasNumber = false;
  
  for (const arg of args) {
    if (Array.isArray(arg)) {
      // It's a range - only numbers count
      for (const val of flattenRange(arg)) {
        if (isError(val)) return val;
        if (typeof val === 'number') {
          hasNumber = true;
          if (val < min) min = val;
        }
      }
    } else {
      // Direct argument - coerce
      if (isError(arg)) return arg;
      const n = toNumber(arg);
      if (isError(n)) return n;
      hasNumber = true;
      if (n < min) min = n;
    }
  }
  
  // MIN with no numbers → 0
  return hasNumber ? min : 0;
}

function fn_MAX(...args: (RuntimeValue | RuntimeValue[][])[]): RuntimeValue {
  let max = -Infinity;
  let hasNumber = false;
  
  for (const arg of args) {
    if (Array.isArray(arg)) {
      // It's a range - only numbers count
      for (const val of flattenRange(arg)) {
        if (isError(val)) return val;
        if (typeof val === 'number') {
          hasNumber = true;
          if (val > max) max = val;
        }
      }
    } else {
      // Direct argument - coerce
      if (isError(arg)) return arg;
      const n = toNumber(arg);
      if (isError(n)) return n;
      hasNumber = true;
      if (n > max) max = n;
    }
  }
  
  // MAX with no numbers → 0
  return hasNumber ? max : 0;
}

function fn_AVERAGE(...args: (RuntimeValue | RuntimeValue[][])[]): RuntimeValue {
  let sum = 0;
  let count = 0;
  
  for (const arg of args) {
    if (Array.isArray(arg)) {
      // It's a range - only numbers count
      for (const val of flattenRange(arg)) {
        if (isError(val)) return val;
        if (typeof val === 'number') {
          sum += val;
          count++;
        }
      }
    } else {
      // Direct argument - coerce
      if (isError(arg)) return arg;
      const n = toNumber(arg);
      if (isError(n)) return n;
      sum += n;
      count++;
    }
  }
  
  // AVERAGE with no numbers → #DIV/0!
  if (count === 0) return { error: '#DIV/0!' };
  
  return sum / count;
}

function fn_AND(...args: (RuntimeValue | RuntimeValue[][])[]): RuntimeValue {
  let hasLogical = false;
  
  for (const arg of args) {
    if (Array.isArray(arg)) {
      // It's a range - skip text/blanks
      for (const val of flattenRange(arg)) {
        if (isError(val)) return val;
        if (typeof val === 'boolean') {
          hasLogical = true;
          if (!val) return false;
        } else if (typeof val === 'number') {
          hasLogical = true;
          if (val === 0) return false;
        }
        // Skip text and blanks in ranges
      }
    } else {
      // Direct argument
      if (isError(arg)) return arg;
      const b = toBoolean(arg);
      if (isError(b)) return b;
      hasLogical = true;
      if (!b) return false;
    }
  }
  
  // No logical values at all → #VALUE!
  if (!hasLogical) return { error: '#VALUE!' };
  
  return true;
}

// ============================================================================
// Functions: Group B (LEFT, RIGHT, LEN, FIND)
// ============================================================================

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

function fn_FIND(find_text: RuntimeValue, within_text: RuntimeValue, start_num: RuntimeValue = 1): RuntimeValue {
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

// ============================================================================
// Functions: Group C (SUMIF, COUNTIF, VLOOKUP)
// ============================================================================

// Wildcard matching for COUNTIF, SUMIF, VLOOKUP
function matchWildcard(text: string, pattern: string): boolean {
  // Convert Excel wildcards to regex: * → .*, ? → ., ~ → escape next
  let regex = '^';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '~' && i + 1 < pattern.length) {
      // Escape next character
      regex += '\\\\' + pattern[i + 1];
      i++;
    } else if (ch === '*') {
      regex += '.*';
    } else if (ch === '?') {
      regex += '.';
    } else {
      // Escape regex special chars
      const parts = ['.', '+', '^', '$', '{', '}', '(', ')', '|', '[', ']', '\\\\'];
      let shouldEscape = false;
      for (const p of parts) {
        if (ch === p) {
          shouldEscape = true;
          break;
        }
      }
      if (shouldEscape) {
        regex += '\\\\' + ch;
      } else {
        regex += ch;
      }
    }
  }
  regex += '$';
  
  try {
    return new RegExp(regex, 'i').test(text); // Case-insensitive
  } catch {
    return false;
  }
}

// Parse criteria like ">5", "<=10", "text", "text*"
function parseCriteria(criteria: RuntimeValue): { op: string; value: any } | null {
  if (isError(criteria)) return null;
  
  if (typeof criteria === 'number') {
    return { op: '=', value: criteria };
  }
  
  if (typeof criteria === 'boolean') {
    return { op: '=', value: criteria };
  }
  
  if (criteria === null) {
    return { op: '=', value: 0 };
  }
  
  const str = String(criteria);
  
  // Check for operator prefix
  const match = str.match(/^(=|<>|<=|>=|<|>)(.*)$/);
  if (match) {
    const op = match[1];
    const valueStr = match[2].trim();
    
    // Try to parse as number
    const num = Number(valueStr);
    if (!isNaN(num)) {
      return { op, value: num };
    }
    
    return { op, value: valueStr };
  }
  
  // No operator - check if it's a number
  const num = Number(str);
  if (!isNaN(num)) {
    return { op: '=', value: num };
  }
  
  // Text with possible wildcards
  return { op: '=', value: str };
}

function matchCriteria(cellValue: RuntimeValue, criteria: RuntimeValue): boolean {
  if (isError(cellValue)) return false;
  
  const parsed = parseCriteria(criteria);
  if (!parsed) return false;
  
  const { op, value } = parsed;
  
  // Handle wildcards for text
  if (typeof value === 'string' && (value.includes('*') || value.includes('?'))) {
    const cellStr = String(cellValue);
    return matchWildcard(cellStr, value);
  }
  
  // Type coercion for comparison
  let cellVal = cellValue;
  if (cellVal === null) cellVal = 0;
  
  if (op === '=') {
    if (typeof value === 'string' && typeof cellVal === 'string') {
      return value.toLowerCase() === cellVal.toLowerCase(); // Case-insensitive
    }
    return cellVal === value;
  }
  
  if (op === '<>') {
    if (typeof value === 'string' && typeof cellVal === 'string') {
      return value.toLowerCase() !== cellVal.toLowerCase();
    }
    return cellVal !== value;
  }
  
  // Numeric comparisons
  const cellNum = typeof cellVal === 'number' ? cellVal : Number(cellVal);
  const valueNum = typeof value === 'number' ? value : Number(value);
  
  if (isNaN(cellNum) || isNaN(valueNum)) return false;
  
  if (op === '<') return cellNum < valueNum;
  if (op === '>') return cellNum > valueNum;
  if (op === '<=') return cellNum <= valueNum;
  if (op === '>=') return cellNum >= valueNum;
  
  return false;
}

function fn_COUNTIF(range: RuntimeValue[][], criteria: RuntimeValue): RuntimeValue {
  if (isError(criteria)) return criteria;
  
  let count = 0;
  
  for (const val of flattenRange(range)) {
    if (isError(val)) return val;
    
    if (matchCriteria(val, criteria)) {
      count++;
    }
  }
  
  return count;
}

function fn_SUMIF(range: RuntimeValue[][], criteria: RuntimeValue, sum_range?: RuntimeValue[][]): RuntimeValue {
  if (isError(criteria)) return criteria;
  
  const sumRange = sum_range || range;
  const flatRange = flattenRange(range);
  const flatSum = flattenRange(sumRange);
  
  let sum = 0;
  
  for (let i = 0; i < flatRange.length; i++) {
    const val = flatRange[i];
    if (isError(val)) return val;
    
    if (matchCriteria(val, criteria)) {
      // Use aligned cell from sum_range
      const sumVal = i < flatSum.length ? flatSum[i] : null;
      if (isError(sumVal)) return sumVal;
      
      if (typeof sumVal === 'number') {
        sum += sumVal;
      } else if (sumVal !== null) {
        const n = toNumber(sumVal);
        if (isError(n)) return n;
        sum += n;
      }
    }
  }
  
  return sum;
}

function fn_VLOOKUP(lookup_value: RuntimeValue, table: RuntimeValue[][], col_index: RuntimeValue, range_lookup: RuntimeValue = true): RuntimeValue {
  if (isError(lookup_value)) return lookup_value;
  if (isError(col_index)) return col_index;
  if (isError(range_lookup)) return range_lookup;
  
  const colIdx = toNumber(col_index);
  if (isError(colIdx)) return colIdx;
  
  const col = Math.floor(colIdx);
  if (col < 1) return { error: '#VALUE!' };
  if (col > table[0].length) return { error: '#REF!' };
  
  const approx = toBoolean(range_lookup);
  const isApprox = !isError(approx) && approx;
  
  // Exact match
  if (!isApprox) {
    for (const row of table) {
      const firstCell = row[0];
      if (isError(firstCell)) continue;
      
      // Exact match with case-insensitive text, wildcards
      if (typeof lookup_value === 'string' && typeof firstCell === 'string') {
        if (matchCriteria(firstCell, lookup_value)) {
          return row[col - 1] || null;
        }
      } else {
        if (firstCell === lookup_value) {
          return row[col - 1] || null;
        }
      }
    }
    return { error: '#N/A' };
  }
  
  // Approximate match (sorted, binary search semantics)
  let lastMatch: RuntimeValue[] | null = null;
  
  for (const row of table) {
    const firstCell = row[0];
    if (isError(firstCell)) continue;
    
    const cmp = compare(firstCell, lookup_value);
    if (isError(cmp)) continue;
    
    if (cmp <= 0) {
      lastMatch = row;
    } else {
      break; // Assumes sorted
    }
  }
  
  if (!lastMatch) return { error: '#N/A' };
  
  return lastMatch[col - 1] || null;
}

// ============================================================================
// Functions: Group D (PMT, PV, EDATE)
// ============================================================================

function fn_PMT(rate: RuntimeValue, nper: RuntimeValue, pv: RuntimeValue, fv: RuntimeValue = 0, type: RuntimeValue = 0): RuntimeValue {
  if (isError(rate)) return rate;
  if (isError(nper)) return nper;
  if (isError(pv)) return pv;
  if (isError(fv)) return fv;
  if (isError(type)) return type;
  
  const r = toNumber(rate);
  if (isError(r)) return r;
  
  const n = toNumber(nper);
  if (isError(n)) return n;
  
  const p = toNumber(pv);
  if (isError(p)) return p;
  
  const f = toNumber(fv);
  if (isError(f)) return f;
  
  const t = toNumber(type);
  if (isError(t)) return t;
  
  // Excel PMT formula with cash-flow sign convention
  if (r === 0) {
    const result = -(p + f) / n;
    if (!isFinite(result)) return { error: '#NUM!' };
    return result;
  }
  
  const pvFactor = p * Math.pow(1 + r, n);
  const numerator = -(r * (pvFactor + f));
  const denominator = (1 + r * t) * (Math.pow(1 + r, n) - 1);
  const result = numerator / denominator;
  
  if (!isFinite(result)) return { error: '#NUM!' };
  return result;
}

function fn_PV(rate: RuntimeValue, nper: RuntimeValue, pmt: RuntimeValue, fv: RuntimeValue = 0, type: RuntimeValue = 0): RuntimeValue {
  if (isError(rate)) return rate;
  if (isError(nper)) return nper;
  if (isError(pmt)) return pmt;
  if (isError(fv)) return fv;
  if (isError(type)) return type;
  
  const r = toNumber(rate);
  if (isError(r)) return r;
  
  const n = toNumber(nper);
  if (isError(n)) return n;
  
  const p = toNumber(pmt);
  if (isError(p)) return p;
  
  const f = toNumber(fv);
  if (isError(f)) return f;
  
  const t = toNumber(type);
  if (isError(t)) return t;
  
  // Check for invalid parameters
  if (n === 0 && r !== 0) return { error: '#NUM!' };
  
  // Excel PV formula
  if (r === 0) {
    const result = -(p * n + f);
    // Normalize -0 to 0
    return result === 0 ? 0 : result;
  }
  
  const factor = Math.pow(1 + r, -n);
  const pvPmt = p * ((1 - factor) / r) * (1 + r * t);
  const pvFv = f * factor;
  const result = -(pvPmt + pvFv);
  
  if (!isFinite(result)) return { error: '#NUM!' };
  return result;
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
  
  // Days in target month
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  
  // Handle fake Feb 29, 1900
  let targetDay = d;
  if (y === 1900 && m === 2 && d === 29) {
    // If we're leaving Feb-1900, the fake 29th should map to the 29th (if target month has it) or 28th
    if (ny !== 1900 || nm !== 2) {
      targetDay = dim >= 29 ? 29 : 28;
    }
  } else {
    targetDay = Math.min(d, dim);
  }
  
  const result = dateToSerial(ny, nm, targetDay);
  
  if (result < 1) return { error: '#NUM!' };
  
  return result;
}

// Date helpers (1900 system with Excel's fake Feb 29, 1900)
const DAY = 86400000;
const BASE = Date.UTC(1899, 11, 31); // serial 0

function serialToDate(s: number): { y: number; m: number; d: number } {
  s = Math.trunc(s);
  
  if (s === 60) return { y: 1900, m: 2, d: 29 }; // Excel's fake 29-Feb-1900
  
  const n = s < 60 ? s : s - 1;
  
  const dt = new Date(BASE + n * DAY);
  
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

function dateToSerial(y: number, m: number, d: number): number {
  const days = Math.round((Date.UTC(y, m - 1, d) - BASE) / DAY);
  
  return days >= 60 ? days + 1 : days;
}
`.trim();
