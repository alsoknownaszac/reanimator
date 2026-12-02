/**
 * Check XLOOKUP failure
 * Counterexample: [[1,null,""],[false,null,0],null]
 * lookupArr=[1,null,""], returnArr=[false,null,0], lookupVal=null
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../../test/support/runtime-loader.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetId = hf.getSheetId(hf.addSheet('S'))!;
const runtime = loadRuntime();

const lookupArr = [1, null, ''];
const returnArr = [false, null, 0];
const lookupVal = null;

console.log('lookupArr:', JSON.stringify(lookupArr));
console.log('returnArr:', JSON.stringify(returnArr));
console.log('lookupVal:', JSON.stringify(lookupVal));

// Normalize to same length (as test does)
const len = Math.min(lookupArr.length, returnArr.length);
const la = lookupArr.slice(0, len);
const ra = returnArr.slice(0, len);

// Convert to column arrays
const lookupArray = la.map((v) => [v]);
const returnArray = ra.map((v) => [v]);

console.log('lookupArray:', JSON.stringify(lookupArray));
console.log('returnArray:', JSON.stringify(returnArray));

// Set up HF grid
const grid = lookupArray.map((row, i) => [...row, ...returnArray[i]]);
console.log('grid:', JSON.stringify(grid));

// Set cells using same logic as evaluateHF
for (let r = 0; r < grid.length; r++) {
  for (let c = 0; c < grid[r].length; c++) {
    let v = grid[r][c];
    let cellValue: any;
    if (v === null || v === undefined) {
      cellValue = null;
    } else if (typeof v === 'string') {
      cellValue = `="${v.replace(/"/g, '""')}"`;
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      cellValue = v;
    } else {
      cellValue = v;
    }
    hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[cellValue]]);
  }
}

// Format lookupVal for formula
const lookupStr =
  lookupVal === null ? '' : typeof lookupVal === 'string' ? `"${lookupVal}"` : lookupVal;
const lookupArrayRef = `A1:A${len}`;
const returnArrayRef = `B1:B${len}`;

const formula = `=XLOOKUP(${lookupStr},${lookupArrayRef},${returnArrayRef})`;
console.log('formula:', formula);

hf.setCellContents({ sheet: sheetId, col: 5, row: 5 }, [[formula]]);
const hfResult = hf.getCellValue({ sheet: sheetId, col: 5, row: 5 });
console.log('HF result:', hfResult);

// Our result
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

const ourResult = toPlain(
  runtime.fn_XLOOKUP(
    toRuntimeValue(lookupVal),
    toRuntimeValue(lookupArray),
    toRuntimeValue(returnArray),
  ),
);
console.log('Our result:', ourResult);

// Check HF cells
console.log('\nHF cells:');
for (let r = 0; r < 3; r++) {
  const a = hf.getCellValue({ sheet: sheetId, col: 0, row: r });
  const b = hf.getCellValue({ sheet: sheetId, col: 1, row: r });
  console.log(
    `  Row ${r}: A=${JSON.stringify(a)} (${typeof a}), B=${JSON.stringify(b)} (${typeof b})`,
  );
}
