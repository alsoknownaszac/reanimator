/**
 * Value comparison logic for proof engine
 * Ported from spike/lib/compare.ts with modifications per design.md
 */

export interface CompareResult {
  match: 'MATCH' | 'MISMATCH';
  reason?: string; // for mismatch
}

/**
 * Compare two values with appropriate tolerance
 *
 * Rules:
 * - Numbers: relative tolerance 1e-9, with special handling for near-zero (absolute 1e-12)
 * - NaN: NaN === NaN is match
 * - Infinity: must match exactly (+Inf with +Inf, -Inf with -Inf)
 * - Errors: must match exactly (both as { error: string } or string)
 * - RuntimeValue format: handles { error: '#...' } as well as plain values
 * - Strings: exact match
 * - Booleans: exact match
 * - null: exact match
 *
 * @param a First value (expected, from Excel cached or oracle)
 * @param b Second value (actual, from generated code)
 * @returns CompareResult with match status and optional reason
 */
export function compareValues(a: unknown, b: unknown): CompareResult {
  // Extract values from RuntimeValue format if present
  const aVal = extractValue(a);
  const bVal = extractValue(b);

  // Handle null
  if (aVal === null && bVal === null) {
    return { match: 'MATCH' };
  }
  if (aVal === null || bVal === null) {
    return { match: 'MISMATCH', reason: `null mismatch: ${aVal} vs ${bVal}` };
  }

  // Handle errors (both should be error strings)
  const aError = extractError(a);
  const bError = extractError(b);
  if (aError !== null && bError !== null) {
    return aError === bError
      ? { match: 'MATCH' }
      : { match: 'MISMATCH', reason: `error mismatch: ${aError} vs ${bError}` };
  }
  if (aError !== null || bError !== null) {
    return { match: 'MISMATCH', reason: `error vs value: ${aError || aVal} vs ${bError || bVal}` };
  }

  // Handle NaN specially (NaN !== NaN in JavaScript)
  if (typeof aVal === 'number' && typeof bVal === 'number') {
    if (Number.isNaN(aVal) && Number.isNaN(bVal)) {
      return { match: 'MATCH' };
    }
    if (Number.isNaN(aVal) || Number.isNaN(bVal)) {
      return { match: 'MISMATCH', reason: `NaN mismatch: ${aVal} vs ${bVal}` };
    }

    // Handle Infinity
    if ((aVal === Infinity || aVal === -Infinity) && (bVal === Infinity || bVal === -Infinity)) {
      return aVal === bVal
        ? { match: 'MATCH' }
        : { match: 'MISMATCH', reason: `infinity mismatch: ${aVal} vs ${bVal}` };
    }
    if (aVal === Infinity || aVal === -Infinity || bVal === Infinity || bVal === -Infinity) {
      return { match: 'MISMATCH', reason: `infinity vs finite: ${aVal} vs ${bVal}` };
    }

    // Numeric comparison with tolerance
    // Exact match (common case for integers)
    if (aVal === bVal) return { match: 'MATCH' };

    // Near-zero absolute tolerance: 1e-12
    const absA = Math.abs(aVal);
    const absB = Math.abs(bVal);
    const maxAbs = Math.max(absA, absB);

    if (maxAbs < 1e-12) {
      // Both values are tiny - use absolute tolerance
      const absDiff = Math.abs(aVal - bVal);
      return absDiff < 1e-12
        ? { match: 'MATCH' }
        : { match: 'MISMATCH', reason: `near-zero diff: ${absDiff.toExponential()} > 1e-12` };
    }

    // Relative tolerance: 1e-9
    const relativeDiff = Math.abs(aVal - bVal) / maxAbs;
    return relativeDiff < 1e-9
      ? { match: 'MATCH' }
      : {
          match: 'MISMATCH',
          reason: `relative diff: ${relativeDiff.toExponential()} > 1e-9 (|${aVal} - ${bVal}|)`,
        };
  }

  // For non-numeric types, use exact equality
  return aVal === bVal
    ? { match: 'MATCH' }
    : {
        match: 'MISMATCH',
        reason: `value mismatch: ${JSON.stringify(aVal)} vs ${JSON.stringify(bVal)}`,
      };
}

/**
 * Extract value from RuntimeValue format or return as-is
 */
function extractValue(val: unknown): number | string | boolean | null {
  if (val === null || val === undefined) return null;

  // Handle RuntimeValue { error: string } format
  if (typeof val === 'object' && val !== null && 'error' in val) {
    return null; // Error values extracted separately
  }

  // Handle plain values
  if (typeof val === 'number' || typeof val === 'string' || typeof val === 'boolean') {
    return val;
  }

  return null;
}

/**
 * Extract error string from value if it's an error
 */
function extractError(val: unknown): string | null {
  if (typeof val === 'object' && val !== null && 'error' in val) {
    const err = (val as { error: unknown }).error;
    return typeof err === 'string' ? err : String(err);
  }
  return null;
}
