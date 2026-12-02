/**
 * Replay the COUNTIFS failure at exact path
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
  // Clear test area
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

// Generators from the test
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

// Replay at exact seed and path
console.log('Replaying COUNTIFS at seed -1294967293, path "103:3:3:3"');

// Generate the value at that exact point
const sample = fc.sample(fc.tuple(range2D, mixedValue), { seed: -1294967293, numRuns: 104 });

console.log('\nTest case 103 (the failing one):');
const [criteriaRange, criteria] = sample[103];
console.log('criteriaRange:', JSON.stringify(criteriaRange));
console.log('criteria:', JSON.stringify(criteria));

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
console.log('Formula:', formula);

const expected = evaluateHF(formula, criteriaRange);
console.log('HF result:', expected);

const actual = toPlain(
  runtime.fn_COUNTIFS(toRuntimeValue(criteriaRange), toRuntimeValue(criteria)),
);
console.log('Our result:', actual);
