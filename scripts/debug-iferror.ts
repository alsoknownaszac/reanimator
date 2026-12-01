import { HyperFormula } from 'hyperformula';
import { ORACLE_CONFIG } from '../src/test-support/oracle.js';
import { loadRuntime } from '../test/support/runtime-loader.js';

const runtime = loadRuntime();
const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('TestSheet');
const sheetId = hf.getSheetId(sheetName)!;

// Counterexample: [null, 0]
// value = null, value_if_error = 0

console.log('Testing IFERROR(null, 0):');

// Our implementation
const ours = runtime.fn_IFERROR(null, 0);
console.log('  Ours:', ours);

// HyperFormula
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[null]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=IFERROR(A1,B1)']]);
const hfResult = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });
console.log('  HF:', hfResult);

console.log('\nMatch?', ours === hfResult);
