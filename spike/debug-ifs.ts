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

// IFS counterexample: [0, {"value":"#DIV/0!"}, " 7 ", 0]
// cond1 = 0 (falsy), val1 = #DIV/0! error
// cond2 = " 7 " (string, should coerce to number 7, then true), val2 = 0
// IFS(0, #DIV/0!, " 7 ", 0)
// cond1=0 → false → try next
// cond2=" 7 " → toNumber(" 7 ") → 7 → toBoolean(7) → true → return val2 = 0

// But wait, our IFS evaluates conditions in order and returns when true
// cond1 = 0 → toBoolean(0) → false → continue
// cond2 = " 7 " → toBoolean(" 7 ") → toNumber(" 7 ") → 7 → 7 !== 0 → true → return 0

// HF nested IF: IF(0, #DIV/0!, IF(" 7 ", 0, NA()))
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[0]]); // A1 = 0
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=1/0']]); // B1 = #DIV/0!
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['" 7 "']]); // C1 = " 7 " as text
// Wait, that's not right. Need to set C1 to the string " 7 "
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=" 7 "']]); // C1 = " 7 "
hf.setCellContents({ sheet: sheetId, col: 3, row: 0 }, [[0]]); // D1 = 0

hf.setCellContents({ sheet: sheetId, col: 4, row: 0 }, [['=IF(A1,B1,IF(C1,D1,NA()))']]);
const hfResult = hf.getCellValue({ sheet: sheetId, col: 4, row: 0 });
console.log('IF(0, #DIV/0!, IF(" 7 ", 0, NA())) HF:', hfResult);

// Our IFS
const ifsResult = runtime.fn_IFS(
  toRuntimeValue(0),
  toRuntimeValue({ value: '#DIV/0!' }),
  toRuntimeValue(' 7 '),
  toRuntimeValue(0),
);
console.log('IFS(0, #DIV/0!, " 7 ", 0) ours:', toPlain(ifsResult));

// What does HF's IF do with " 7 " as condition?
hf.setCellContents({ sheet: sheetId, col: 5, row: 0 }, [['=IF(C1,1,2)']]);
console.log('IF(" 7 ", 1, 2) HF:', hf.getCellValue({ sheet: sheetId, col: 5, row: 0 }));
