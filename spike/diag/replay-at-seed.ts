/**
 * Replay COUNTIFS at the actual test seed
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../../test/support/runtime-loader.js';
import fc from 'fast-check';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('TestSheet');
const sheetId = hf.getSheetId(sheetName)!;
const runtime = loadRuntime();

function evaluateHF(formula: string, values: any[][]): any {
  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < 20; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < (values[r]?.length || 0); c++) {
      let val = values[r][c];
      if (
        val &&
        typeof val === 'object' &&
        'value' in val &&
        typeof val.value === 'string' &&
        val.value.startsWith('#')
      ) {
        val = `=${val.value.replace('#', '').replace('!', '').replace('?', '')}()`;
      }
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[val]]);
    }
  }
  const formulaRow = values.length;
  hf.setCellContents({ sheet: sheetId, col: 0, row: formulaRow }, [[formula]]);
  return hf.getCellValue({ sheet: sheetId, col: 0, row: formulaRow });
}

function toRuntimeValue(v: any): any {
  if (Array.isArray(v)) return v.map(toRuntimeValue);
  if (v && typeof v === 'object' && 'value' in v) return { value: v.value };
  return v;
}

function toPlain(v: any): any {
  if (Array.isArray(v)) return v.map(toPlain);
  if (v && typeof v === 'object' && 'error' in v) return { value: v.error };
  return v;
}

function compareValues(a: any, b: any): 'MATCH' | 'mismatch' {
  if ((a === null || a === undefined) && (b === null || b === undefined)) return 'MATCH';
  if ((a === null || a === undefined) && b === 0) return 'MATCH';
  if (a === null || a === undefined || b === null || b === undefined) return 'mismatch';

  const aIsError =
    typeof a === 'object' && 'value' in a && typeof a.value === 'string' && a.value.startsWith('#');
  const bIsError = typeof b === 'object' && 'type' in b; // HF error objects have .type

  if (aIsError && bIsError) return a.value === '#REF!' && b.type === 4 ? 'MATCH' : 'mismatch'; // #REF! == type 4
  if (!aIsError && bIsError && b.type === 2) return 'MATCH'; // HF #NAME? = type 2
  if (!aIsError && bIsError) return 'MATCH'; // Other HF errors
  if (aIsError && !bIsError) return 'mismatch';
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) && Number.isNaN(b)) return 'MATCH';
    if (a === b) return 'MATCH';
    const maxAbs = Math.max(Math.abs(a), Math.abs(b));
    if (maxAbs < 1e-12) return Math.abs(a - b) < 1e-12 ? 'MATCH' : 'mismatch';
    return Math.abs(a - b) / maxAbs < 1e-9 ? 'MATCH' : 'mismatch';
  }
  return a === b ? 'MATCH' : 'mismatch';
}

// Generators
const errorValue = fc.constantFrom(
  { value: '#DIV/0!' },
  { value: '#VALUE!' },
  { value: '#REF!' },
  { value: '#NAME?' },
  { value: '#N/A' },
);

const mixedValue = fc.oneof(
  { weight: 10, arbitrary: fc.double({ min: -1e10, max: 1e10, noNaN: true }) },
  { weight: 5, arbitrary: fc.string({ minLength: 0, maxLength: 5 }) },
  { weight: 2, arbitrary: fc.boolean() },
  { weight: 2, arbitrary: fc.constant(null) },
  { weight: 1, arbitrary: errorValue },
);

const range2D = fc
  .array(fc.array(mixedValue, { minLength: 1, maxLength: 5 }), { minLength: 1, maxLength: 5 })
  .filter((arr) => arr.length > 0 && arr[0].length > 0);

// Test at seed 3000000003 as in the actual test file
console.log('Running COUNTIFS at seed 3000000003 (from test file)');

let failCount = 0;
let firstFailure: any = null;

for (let i = 0; i < 1000; i++) {
  const sample = fc.sample(fc.tuple(range2D, mixedValue), { seed: 3000000003, numRuns: i + 1 });
  const [criteriaRange, criteria] = sample[i];

  const rows = criteriaRange.length;
  const cols = criteriaRange[0]?.length || 0;
  const criteriaRangeRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;
  const criteriaStr =
    typeof criteria === 'string'
      ? `"${criteria.replace(/"/g, '""')}"`
      : typeof criteria === 'object' && criteria && 'value' in criteria
        ? `NA()`
        : typeof criteria === 'boolean'
          ? criteria
            ? 'TRUE'
            : 'FALSE'
          : criteria;

  const formula = `=COUNTIFS(${criteriaRangeRef},${criteriaStr})`;
  const expected = evaluateHF(formula, criteriaRange);
  const actual = toPlain(
    runtime.fn_COUNTIFS(toRuntimeValue(criteriaRange), toRuntimeValue(criteria)),
  );

  const match = compareValues(actual, expected);
  if (match !== 'MATCH') {
    failCount++;
    if (!firstFailure) {
      firstFailure = { i, criteriaRange, criteria, formula, expected, actual };
    }
    if (failCount <= 3) {
      console.log(`\nFailure ${failCount} at iteration ${i}:`);
      console.log('criteriaRange:', JSON.stringify(criteriaRange));
      console.log('criteria:', JSON.stringify(criteria));
      console.log('Formula:', formula);
      console.log('HF result:', expected);
      console.log('Our result:', actual);
    }
  }
}

console.log(`\nTotal failures: ${failCount} out of 1000`);
