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

// IFS counterexample: [null, 0, 1, null]
// IF(null, 0, IF(1, null, NA()))
// Our IFS(null, 0, 1, null)
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[null]]); // A1 = blank
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[0]]); // B1 = 0
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [[1]]); // C1 = 1
hf.setCellContents({ sheet: sheetId, col: 3, row: 0 }, [[null]]); // D1 = blank
hf.setCellContents({ sheet: sheetId, col: 4, row: 0 }, [['=IF(A1,B1,IF(C1,D1,NA()))']]);
const hfResult = hf.getCellValue({ sheet: sheetId, col: 4, row: 0 });
console.log('IF(null,0,IF(1,null,NA())) HF:', hfResult);

const ifsResult = runtime.fn_IFS(null, 0, 1, null);
console.log('IFS(null, 0, 1, null) ours:', ifsResult);

// What does our toBoolean(null) return?
// Looking at code: isBlank(null) → true → return false
// So IFS should return value at index 1 since cond1=false → try cond2=1 → true → return val2=null
// Our IFS(null, 0, 1, null) → cond1=null→false, skip → cond2=1→true → return null
// HF IF: IF(blank, 0, IF(1, blank, NA())) → blank is false → IF(1, blank, NA()) → 1→true → blank
// But HF returns 0 for blank?
console.log('compareValues(null, 0):', compareValues(null, 0));
console.log('toPlain(ifsResult):', toPlain(ifsResult));

// The issue is HF coerces blank to 0 on output!
// Our fn_IFS returns null, HF's IF returns 0 (HF blank→0 coercion)
