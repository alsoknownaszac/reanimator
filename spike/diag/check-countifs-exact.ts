/**
 * Check COUNTIFS counterexample exactly as the property test does
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../../test/support/runtime-loader.js';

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
  // Set values with correct type representation
  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < (values[r]?.length || 0); c++) {
      let val = values[r][c];
      // Handle error objects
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
  // Set formula in cell below the data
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

// Exact counterexample: [[["TRUE",1],[0]],"TRUE"]
// This means: criteriaRange = [["TRUE",1],[0]], criteria = "TRUE"

const criteriaRange = [['TRUE', 1], [0]];
const criteria = 'TRUE';

console.log('COUNTIFS Counterexample Analysis');
console.log('================================');
console.log('criteriaRange:', JSON.stringify(criteriaRange));
console.log('criteria:', JSON.stringify(criteria));

const rows = criteriaRange.length;
const cols = criteriaRange[0]?.length || 0;
console.log('rows:', rows, 'cols:', cols);

const criteriaRangeRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;
console.log('criteriaRangeRef:', criteriaRangeRef);

// Criteria formatting - exactly as test does
const criteriaStr =
  typeof criteria === 'string'
    ? `"${criteria.replace(/"/g, '""')}"`
    : typeof criteria === 'object' && criteria && 'value' in criteria
      ? `NA()`
      : criteria;
console.log('criteriaStr:', criteriaStr);

const formula = `=COUNTIFS(${criteriaRangeRef},${criteriaStr})`;
console.log('Formula:', formula);

const expected = evaluateHF(formula, criteriaRange);
console.log('HF result:', expected, typeof expected);

const actual = toPlain(
  runtime.fn_COUNTIFS(toRuntimeValue(criteriaRange), toRuntimeValue(criteria)),
);
console.log('Our result:', actual, typeof actual);

// Check if match
console.log('\nExpected:', JSON.stringify(expected));
console.log('Actual:', JSON.stringify(actual));

// The criteriaRange has a jagged row: [0] only has 1 element, but first row has 2
// Let's trace through what happens
console.log('\n--- Grid analysis ---');
for (let r = 0; r < criteriaRange.length; r++) {
  for (let c = 0; c < (criteriaRange[r]?.length || 0); c++) {
    console.log(`Cell [${r}][${c}] = ${JSON.stringify(criteriaRange[r][c])}`);
  }
}
console.log('\nNote: Row 1 has only 1 element while row 0 has 2!');
console.log('This is a jagged array.');

// What does HyperFormula do with jagged arrays?
// In HF, we set cells individually, so it should work
// But in our implementation, the range is passed as-is

console.log('\n--- Checking HF cell values ---');
for (let r = 0; r < 3; r++) {
  for (let c = 0; c < 3; c++) {
    const val = hf.getCellValue({ sheet: sheetId, col: c, row: r });
    console.log(`HF Cell [${r}][${c}] = ${JSON.stringify(val)}`);
  }
}
