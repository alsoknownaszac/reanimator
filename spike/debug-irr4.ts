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

// IRR counterexample: [[0,-1,571,0]]
const values = [[0, -1, 571, 0]];

// Set up in HF
const flatValues = values.flat();
for (let i = 0; i < flatValues.length; i++) {
  hf.setCellContents({ sheet: sheetId, col: 0, row: i }, [[flatValues[i]]]);
}
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[`=IRR(A1:A${flatValues.length})`]]);
const hfResult = hf.getCellValue({ sheet: sheetId, col: 1, row: 0 });
console.log('HF IRR:', hfResult);

const ourResult = toPlain(runtime.fn_IRR(toRuntimeValue(values) as unknown[][]));
console.log('Ours IRR:', ourResult);

const match = compareValues(ourResult, hfResult);
console.log('Match:', match);

// Cash flows: 0, -1, 571, 0
// hasPositive: 571 > 0 → true
// hasNegative: -1 < 0 → true
// Sum at t=0: 0
// NPV(r) = 0 - 1/(1+r) + 571/(1+r)^2 + 0
// At r=0: 0 - 1 + 571 = 570
// IRR should make NPV = 0
// -1 + 571/(1+r) = 0
// 571/(1+r) = 1
// 1+r = 571
// r = 570

console.log('Expected IRR around:', 570);
