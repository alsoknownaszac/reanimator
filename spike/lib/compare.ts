/**
 * Value comparison logic for Spike 01 - Task C (R3)
 * Compares Excel cached values with HyperFormula computed values
 */

/**
 * Volatile functions that should be excluded from equivalence testing
 * These functions return different values on each calculation
 */
const VOLATILE_FUNCTIONS = new Set([
  'NOW',
  'TODAY',
  'RAND',
  'RANDBETWEEN',
  'OFFSET', // Can be volatile depending on usage
  'INDIRECT', // Can be volatile
  'INFO', // Some variants are volatile
]);

/**
 * Check if a formula contains a volatile function
 */
export function isVolatile(formula: string): boolean {
  // Strip string literals to avoid false positives
  const cleaned = formula.replace(/"[^"]*"/g, '""');

  // Extract function names
  const regex = /\b([A-Z][A-Z0-9_.]*)\s*\(/gi;
  const matches = [...cleaned.matchAll(regex)];

  for (const match of matches) {
    let funcName = (match[1] || '').toUpperCase();
    // Strip _xlfn. prefix
    if (funcName.startsWith('_XLFN.')) {
      funcName = funcName.substring(6);
    }
    if (VOLATILE_FUNCTIONS.has(funcName)) {
      return true;
    }
  }

  return false;
}

/**
 * Check if a formula contains an external reference
 * External refs are identified by brackets containing a workbook name: [Book.xlsx]
 */
export function hasExternalRef(formula: string): boolean {
  // Look for pattern [filename.xls] or [filename.xlsx] etc
  // This is the Excel syntax for external workbook references
  return /\[[^\]]+\.xl[sxmb]+\]/i.test(formula);
}

/**
 * Compare two values with appropriate tolerance
 *
 * Rules:
 * - Numbers: relative tolerance 1e-9, with special handling for near-zero
 * - NaN: NaN === NaN is match
 * - Infinity: must match exactly (+Inf with +Inf, -Inf with -Inf)
 * - Errors: must match exactly as strings
 * - Strings: exact match
 * - Booleans: exact match
 *
 * @param excelVal Value from Excel cached result
 * @param hfVal Value from HyperFormula computation
 * @param type Cell type: 'n' (number), 's' (string), 'b' (boolean), 'e' (error)
 * @returns 'match' or 'mismatch'
 */
export function compareValues(
  excelVal: number | string | boolean,
  hfVal: number | string | boolean,
  type: 'n' | 's' | 'b' | 'e',
): 'match' | 'mismatch' {
  // Handle NaN specially (NaN !== NaN in JavaScript)
  if (typeof excelVal === 'number' && typeof hfVal === 'number') {
    if (Number.isNaN(excelVal) && Number.isNaN(hfVal)) {
      return 'match';
    }
    if (Number.isNaN(excelVal) || Number.isNaN(hfVal)) {
      return 'mismatch';
    }

    // Handle Infinity
    if (
      (excelVal === Infinity || excelVal === -Infinity) &&
      (hfVal === Infinity || hfVal === -Infinity)
    ) {
      return excelVal === hfVal ? 'match' : 'mismatch';
    }
    if (
      excelVal === Infinity ||
      excelVal === -Infinity ||
      hfVal === Infinity ||
      hfVal === -Infinity
    ) {
      return 'mismatch';
    }

    // Numeric comparison with tolerance
    const a = excelVal;
    const b = hfVal;

    // Exact match (common case for integers)
    if (a === b) return 'match';

    // Near-zero absolute tolerance: 1e-12
    const absA = Math.abs(a);
    const absB = Math.abs(b);
    const maxAbs = Math.max(absA, absB);

    if (maxAbs < 1e-12) {
      // Both values are tiny - use absolute tolerance
      return Math.abs(a - b) < 1e-12 ? 'match' : 'mismatch';
    }

    // Relative tolerance: 1e-9
    const relativeDiff = Math.abs(a - b) / maxAbs;
    return relativeDiff < 1e-9 ? 'match' : 'mismatch';
  }

  // For non-numeric types, use exact equality
  return excelVal === hfVal ? 'match' : 'mismatch';
}
