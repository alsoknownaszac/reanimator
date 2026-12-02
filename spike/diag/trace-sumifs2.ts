/**
 * Trace new SUMIFS failure:
 * [[[0,0],[1],[{"value":"#DIV/0!"}]],[[0,0],[0]],0]
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../../test/support/runtime-loader.js';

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
  if (
    typeof v === 'object' &&
    'value' in v &&
    typeof v.value === 'string' &&
    v.value.startsWith('#')
  )
    return { error: v.value };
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

// Counterexample: [[[0,0],[1],[{"value":"#DIV/0!"}]],[[0,0],[0]],0]
const sumRange = [[0, 0], [1], [{ value: '#DIV/0!' }]];
const criteriaRange = [[0, 0], [0]];
const criteria = 0;

console.log('sumRange:', JSON.stringify(sumRange));
console.log('criteriaRange:', JSON.stringify(criteriaRange));
console.log('criteria:', criteria);

// Normalize
const rows = Math.min(sumRange.length, criteriaRange.length);
const cols = Math.min(sumRange[0]?.length || 0, criteriaRange[0]?.length || 0);
const sr = sumRange.slice(0, rows).map((r) => r.slice(0, cols));
const cr = criteriaRange.slice(0, rows).map((r) => r.slice(0, cols));

console.log('\nNormalized:');
console.log('sr:', JSON.stringify(sr));
console.log('cr:', JSON.stringify(cr));
console.log('rows:', rows, 'cols:', cols);

const sumRangeRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;
const criteriaRangeRef = `${String.fromCharCode(64 + cols + 1)}1:${String.fromCharCode(64 + cols * 2)}${rows}`;
const grid = sr.map((row, r) => [...row, ...cr[r]]);

console.log('sumRangeRef:', sumRangeRef);
console.log('criteriaRangeRef:', criteriaRangeRef);
console.log('grid:', JSON.stringify(grid));

const formula = `=SUMIFS(${sumRangeRef},${criteriaRangeRef},${criteria})`;
console.log('formula:', formula);

const expected = evaluateHF(formula, grid);
console.log('\nHF result:', JSON.stringify(expected));

const actual = toPlain(
  runtime.fn_SUMIFS(toRuntimeValue(sr), toRuntimeValue(cr), toRuntimeValue(criteria)),
);
console.log('Our result:', JSON.stringify(actual));

// Inspect HF cells
console.log('\n--- HF Grid ---');
for (let r = 0; r < 3; r++) {
  const row: string[] = [];
  for (let c = 0; c < 4; c++) {
    const val = hf.getCellValue({ sheet: sheetId, col: c, row: r });
    row.push(String(val));
  }
  console.log(`Row ${r}: [${row.join(', ')}]`);
}
