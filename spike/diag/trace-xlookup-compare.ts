/**
 * Trace XLOOKUP comparison
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../../test/support/runtime-loader.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetId = hf.getSheetId(hf.addSheet('S'))!;
const runtime = loadRuntime();

function evaluateHF(formula: string, values: any[][]): any {
  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < 20; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < values[r].length; c++) {
      const v = values[r][c];
      let cellValue: any;
      if (v === null || v === undefined) cellValue = null;
      else if (typeof v === 'string') cellValue = `="${v.replace(/"/g, '""')}"`;
      else if (typeof v === 'number' || typeof v === 'boolean') cellValue = v;
      else if (typeof v === 'object' && 'value' in v) {
        if (v.value === '#DIV/0!') cellValue = '=1/0';
        else if (v.value === '#N/A') cellValue = '=NA()';
        else cellValue = v.value;
      } else cellValue = v;
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[cellValue]]);
    }
  }
  hf.setCellContents({ sheet: sheetId, col: 10, row: 10 }, [[formula]]);
  const result = hf.getCellValue({ sheet: sheetId, col: 10, row: 10 });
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
  if (typeof v === 'object' && 'value' in v) return { error: v.value };
  if (Array.isArray(v))
    return v.map((row) => (Array.isArray(row) ? row.map(toRuntimeValue) : toRuntimeValue(row)));
  return v;
}

function toPlain(v: any): any {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object' && 'error' in v) return { value: v.error };
  if (Array.isArray(v))
    return v.map((row) => (Array.isArray(row) ? row.map(toPlain) : toPlain(row)));
  return v;
}

// Same as test logic
const lookupArr = [1, null, ''];
const returnArr = [false, null, 0];
const lookupVal = null;

const len = Math.min(lookupArr.length, returnArr.length);
const la = lookupArr.slice(0, len);
const ra = returnArr.slice(0, len);
const lookupArray = la.map((v) => [v]);
const returnArray = ra.map((v) => [v]);
const grid = lookupArray.map((row, i) => [...row, ...returnArray[i]]);

const lookupStr =
  typeof lookupVal === 'string'
    ? `"${lookupVal.replace(/"/g, '""')}"`
    : typeof lookupVal === 'boolean'
      ? lookupVal
        ? 'TRUE'
        : 'FALSE'
      : typeof lookupVal === 'object' && lookupVal && 'value' in lookupVal
        ? `NA()`
        : lookupVal;

const lookupArrayRef = `A1:A${len}`;
const returnArrayRef = `B1:B${len}`;
const formula = `=XLOOKUP(${lookupStr},${lookupArrayRef},${returnArrayRef})`;

console.log('formula:', formula);
console.log('grid:', JSON.stringify(grid));

const expected = evaluateHF(formula, grid);
console.log('expected:', expected, typeof expected);

const actual = toPlain(
  runtime.fn_XLOOKUP(
    toRuntimeValue(lookupVal),
    toRuntimeValue(lookupArray),
    toRuntimeValue(returnArray),
  ),
);
console.log('actual:', actual, typeof actual);

// Check compareValues logic
const a = actual;
const b = expected;

console.log('\n--- compareValues analysis ---');
console.log('a:', a, '| typeof:', typeof a);
console.log('b:', b, '| typeof:', typeof b);

const aIsError =
  typeof a === 'object' &&
  a !== null &&
  'value' in a &&
  typeof a.value === 'string' &&
  a.value.startsWith('#');
const bIsError =
  typeof b === 'object' &&
  b !== null &&
  'value' in b &&
  typeof b.value === 'string' &&
  b.value.startsWith('#');

console.log('aIsError:', aIsError);
console.log('bIsError:', bIsError);

if (!aIsError && bIsError) {
  console.log('Case: !aIsError && bIsError → should return MATCH');
} else {
  console.log('Case does not match !aIsError && bIsError');
}
