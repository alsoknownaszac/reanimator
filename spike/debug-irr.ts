import { loadRuntime } from '../test/support/runtime-loader.js';
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../src/test-support/oracle.js';
import { compareValues } from '../test/support/oracle-compare.js';

const runtime = loadRuntime();
const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheet = hf.addSheet('Test');
const sheetId = hf.getSheetId(sheet)!;

function toPlain(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'object' && v !== null && 'error' in v) {
    return { value: (v as { error: string }).error };
  }
  return v;
}

function toRuntimeValue(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'object' && v !== null && 'value' in v && typeof (v as any).value === 'string') {
    return { error: (v as any).value };
  }
  if (Array.isArray(v)) {
    return v.map((row) => (Array.isArray(row) ? row.map(toRuntimeValue) : toRuntimeValue(row)));
  }
  return v;
}

// Test case [[0,6,-4]]
const values = [[0, 6, -4]];
const rows = values.length;
const cols = values[0].length;

// Build column grid for HF
const grid = [];
for (let r = 0; r < rows; r++) {
  for (let c = 0; c < cols; c++) {
    grid.push([values[r][c]]);
  }
}
console.log('Grid for HF:', grid);

// Set up grid in HF
for (let i = 0; i < grid.length; i++) {
  hf.setCellContents({ sheet: sheetId, col: 0, row: i }, [grid[i]]);
}
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[`=IRR(A1:A${grid.length})`]]);
console.log('HF IRR:', hf.getCellValue({ sheet: sheetId, col: 1, row: 0 }));

// But the property test passes values directly as [[0,6,-4]] (a single row)
// Our IRR processes 2D array by flattening: for row of values, for val of row
// So [[0,6,-4]] becomes [0, 6, -4] which is correct
const ourResult = toPlain(runtime.fn_IRR(toRuntimeValue(values) as unknown[][]));
console.log('Ours IRR [[0,6,-4]]:', ourResult);

// The HF formula uses column format: A1:A3
// But our input is row format: [[0,6,-4]]
// This means HF and our function see different things!
// HF: IRR(A1:A3) where A1=0, A2=6, A3=-4
// Ours: fn_IRR([[0,6,-4]]) → flattens to [0,6,-4] → same cash flows
// So they should match

const match = compareValues(ourResult, hf.getCellValue({ sheet: sheetId, col: 1, row: 0 }));
console.log('Match:', match);
