/**
 * Trace through the SUMIFS test exactly as it runs
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../../test/support/runtime-loader.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('TestSheet');
const sheetId = hf.getSheetId(sheetName)!;
const runtime = loadRuntime();

// Exact evaluateHF from test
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
        cellValue = null;
      } else if (typeof v === 'string') {
        const escaped = v.replace(/"/g, '""');
        cellValue = `="${escaped}"`;
      } else if (typeof v === 'number' || typeof v === 'boolean') {
        cellValue = v;
      } else if (typeof v === 'object' && 'value' in v) {
        if (v.value === '#DIV/0!') cellValue = '=1/0';
        else if (v.value === '#N/A') cellValue = '=NA()';
        else if (v.value === '#VALUE!') cellValue = '=VALUE("error")';
        else if (v.value === '#REF!') cellValue = '=A1048577';
        else if (v.value === '#NAME?') cellValue = '=UNDEFINED()';
        else if (v.value === '#NUM!') cellValue = '=SQRT(-1)';
        else if (v.value === '#NULL!') cellValue = '=A1:A2 B1:B2';
        else cellValue = v.value;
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

function toRuntimeValue(v: any): any {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v;
  if (
    typeof v === 'object' &&
    'value' in v &&
    typeof v.value === 'string' &&
    v.value.startsWith('#')
  ) {
    return { error: v.value };
  }
  if (Array.isArray(v)) {
    return v.map((row) => (Array.isArray(row) ? row.map(toRuntimeValue) : toRuntimeValue(row)));
  }
  return v;
}

function toPlain(v: any): any {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'object' && 'error' in v) return { value: v.error };
  if (Array.isArray(v)) {
    return v.map((row) => (Array.isArray(row) ? row.map(toPlain) : toPlain(row)));
  }
  return v;
}

// Counterexample data
const sumRange = [[''], [{ value: '#DIV/0!' }, 1]];
const criteriaRange = [[''], [null, 0], [0]];
const criteria = null;

console.log('='.repeat(60));
console.log('SUMIFS TEST TRACE');
console.log('='.repeat(60));

// Normalize ranges
const rows = Math.min(sumRange.length, criteriaRange.length);
const cols = Math.min(sumRange[0]?.length || 0, criteriaRange[0]?.length || 0);
const sr = sumRange.slice(0, rows).map((r) => r.slice(0, cols));
const cr = criteriaRange.slice(0, rows).map((r) => r.slice(0, cols));

console.log('Normalized sr:', JSON.stringify(sr));
console.log('Normalized cr:', JSON.stringify(cr));

// Build refs and grid
const sumRangeRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;
const criteriaRangeRef = `${String.fromCharCode(64 + cols + 1)}1:${String.fromCharCode(64 + cols * 2)}${rows}`;
const grid = sr.map((row, r) => [...row, ...cr[r]]);

console.log('sumRangeRef:', sumRangeRef);
console.log('criteriaRangeRef:', criteriaRangeRef);
console.log('grid:', JSON.stringify(grid));

// Criteria formatting
const criteriaStr =
  typeof criteria === 'string'
    ? `"${criteria.replace(/"/g, '""')}"`
    : typeof criteria === 'object' && criteria && 'value' in criteria
      ? `NA()`
      : criteria;

console.log('criteriaStr:', criteriaStr, '(type:', typeof criteriaStr + ')');

const formula = `=SUMIFS(${sumRangeRef},${criteriaRangeRef},${criteriaStr})`;
console.log('formula:', formula);

console.log('\n--- Calling evaluateHF ---');
const expected = evaluateHF(formula, grid);
console.log('expected:', JSON.stringify(expected));

console.log('\n--- Calling our runtime ---');
const runtimeSr = toRuntimeValue(sr);
const runtimeCr = toRuntimeValue(cr);
const runtimeCriteria = toRuntimeValue(criteria);
console.log('runtimeSr:', JSON.stringify(runtimeSr));
console.log('runtimeCr:', JSON.stringify(runtimeCr));
console.log('runtimeCriteria:', JSON.stringify(runtimeCriteria));

const actual = toPlain(runtime.fn_SUMIFS(runtimeSr, runtimeCr, runtimeCriteria));
console.log('actual:', JSON.stringify(actual));

console.log('\n--- Comparison ---');
console.log('expected:', JSON.stringify(expected));
console.log('actual:', JSON.stringify(actual));

// Are they both errors?
const aIsError =
  typeof actual === 'object' &&
  actual &&
  'value' in actual &&
  typeof actual.value === 'string' &&
  actual.value.startsWith('#');
const bIsError =
  typeof expected === 'object' &&
  expected &&
  'value' in expected &&
  typeof expected.value === 'string' &&
  expected.value.startsWith('#');
console.log('aIsError:', aIsError, 'bIsError:', bIsError);

if (aIsError && bIsError) {
  console.log('Both are errors:');
  console.log('  actual.value:', actual.value);
  console.log('  expected.value:', expected.value);
}
