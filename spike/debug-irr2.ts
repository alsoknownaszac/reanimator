import { loadRuntime } from '../test/support/runtime-loader.js';
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../src/test-support/oracle.js';
import { compareValues } from '../test/support/oracle-compare.js';

const runtime = loadRuntime();

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('Test');
const sheetId = hf.getSheetId(sheetName)!;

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

// Try multiple IRR cases to find one that fails
const testCases = [
  [[1], [1], [0], [-1]],
  [[0], [5], [-5]],
  [[-1000], [500], [500], [500]],
];

for (const values of testCases) {
  // Clear sheet
  for (let i = 0; i < 10; i++) {
    hf.setCellContents({ sheet: sheetId, col: 0, row: i }, [[null]]);
  }

  // Set values
  for (let i = 0; i < values.length; i++) {
    hf.setCellContents({ sheet: sheetId, col: 0, row: i }, [values[i]]);
  }
  hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[`=IRR(A1:A${values.length})`]]);

  const hfResult = hf.getCellValue({ sheet: sheetId, col: 1, row: 0 });
  const ourResult = toPlain(runtime.fn_IRR(toRuntimeValue(values) as unknown[][]));
  const match = compareValues(ourResult, hfResult);

  console.log('Values:', JSON.stringify(values));
  console.log('HF:', hfResult);
  console.log('Ours:', ourResult);
  console.log('Match:', match);
  console.log('---');
}
