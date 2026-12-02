/**
 * Check the specific SUMIFS failure:
 * [[[""],[{"value":"#DIV/0!"},1]],[[""],[null,0],[0]],null]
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
    for (let c = 0; c < (values[r]?.length || 0); c++) {
      let val = values[r][c];
      if (val === null || val === undefined) {
        val = null;
      } else if (typeof val === 'string') {
        val = `="${val.replace(/"/g, '""')}"`;
      } else if (typeof val === 'object' && 'value' in val) {
        if (val.value === '#DIV/0!') val = '=1/0';
        else if (val.value === '#N/A') val = '=NA()';
        else if (val.value === '#VALUE!') val = '=VALUE("error")';
        else val = val.value;
      }
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[val]]);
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

// Counterexample: [[[""],[{"value":"#DIV/0!"},1]],[[""],[null,0],[0]],null]
// sumRange = [[""], [{"value":"#DIV/0!"},1]]
// criteriaRange = [[""], [null,0], [0]]
// criteria = null

const sumRange = [[''], [{ value: '#DIV/0!' }, 1]];
const criteriaRange = [[''], [null, 0], [0]];
const criteria = null;

console.log('SUMIFS Failure Analysis');
console.log('='.repeat(50));
console.log('sumRange:', JSON.stringify(sumRange));
console.log('criteriaRange:', JSON.stringify(criteriaRange));
console.log('criteria:', criteria);

// Test does: Ensure ranges have same shape
const rows = Math.min(sumRange.length, criteriaRange.length);
const cols = Math.min(sumRange[0]?.length || 0, criteriaRange[0]?.length || 0);
const sr = sumRange.slice(0, rows).map((r) => r.slice(0, cols));
const cr = criteriaRange.slice(0, rows).map((r) => r.slice(0, cols));

console.log('\nAfter shape normalization:');
console.log('rows:', rows, 'cols:', cols);
console.log('sr:', JSON.stringify(sr));
console.log('cr:', JSON.stringify(cr));

// Build formula: SUMIFS(A1:Cn, D1:Gn, criteria)
const sumRangeRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;
const criteriaRangeRef = `${String.fromCharCode(64 + cols + 1)}1:${String.fromCharCode(64 + cols * 2)}${rows}`;
console.log('sumRangeRef:', sumRangeRef);
console.log('criteriaRangeRef:', criteriaRangeRef);

// Set up grid
const grid = sr.map((row, r) => [...row, ...cr[r]]);
console.log('grid:', JSON.stringify(grid));

// Criteria formatting - null criteria
const criteriaStr =
  criteria === null
    ? ''
    : typeof criteria === 'string'
      ? `"${criteria.replace(/"/g, '""')}"`
      : criteria;
const formula = `=SUMIFS(${sumRangeRef},${criteriaRangeRef},${criteriaStr})`;
console.log('formula:', formula);

const expected = evaluateHF(formula, grid);
console.log('\nHF result:', expected);

const actual = toPlain(
  runtime.fn_SUMIFS(toRuntimeValue(sr), toRuntimeValue(cr), toRuntimeValue(criteria)),
);
console.log('Our result:', actual);

// Let me check what HF sees in each cell
console.log('\n--- HF Grid State ---');
for (let r = 0; r < 3; r++) {
  for (let c = 0; c < 4; c++) {
    const val = hf.getCellValue({ sheet: sheetId, col: c, row: r });
    console.log(`Cell [${r}][${c}] = ${JSON.stringify(val)}`);
  }
}

// What does null criteria mean in HF?
console.log('\n--- Testing null/empty criteria in HF ---');
hf.setCellContents({ sheet: sheetId, col: 10, row: 11 }, [['=COUNTIF(A1:A2,"")']]);
console.log('COUNTIF(A1:A2,""):', hf.getCellValue({ sheet: sheetId, col: 10, row: 11 }));

hf.setCellContents({ sheet: sheetId, col: 10, row: 12 }, [['=COUNTIF(A1:A2,)']]);
console.log('COUNTIF(A1:A2,):', hf.getCellValue({ sheet: sheetId, col: 10, row: 12 }));
