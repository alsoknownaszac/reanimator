import { HyperFormula } from 'hyperformula';
import { ORACLE_CONFIG } from '../src/test-support/oracle.js';
import { loadRuntime } from '../test/support/runtime-loader.js';

const runtime = loadRuntime();
const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('TestSheet');
const sheetId = hf.getSheetId(sheetName)!;

function setupCell(col: number, row: number, value: any) {
  let cellValue: any;
  if (value === null || value === undefined) {
    cellValue = null;
  } else if (typeof value === 'object' && 'value' in value) {
    // Error - use formula
    if (value.value === '#DIV/0!') cellValue = '=1/0';
    else if (value.value === '#N/A') cellValue = '=NA()';
    else if (value.value === '#VALUE!') cellValue = '=VALUE("error")';
    else if (value.value === '#REF!') cellValue = '=A1048577';
    else if (value.value === '#NAME?') cellValue = '=UNDEFINED()';
    else if (value.value === '#NUM!') cellValue = '=SQRT(-1)';
    else cellValue = value.value;
  } else if (typeof value === 'string') {
    cellValue = `="${value.replace(/"/g, '""')}"`;
  } else {
    cellValue = value;
  }
  hf.setCellContents({ sheet: sheetId, col, row }, [[cellValue]]);
}

function toRuntimeValue(v: any): any {
  if (v === null) return null;
  if (typeof v === 'object' && 'value' in v) return { error: v.value };
  if (Array.isArray(v))
    return v.map((row) => (Array.isArray(row) ? row.map(toRuntimeValue) : toRuntimeValue(row)));
  return v;
}

console.log('=== IFERROR ===');
console.log('Counterexample: [null, 99]');
setupCell(0, 0, null);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=IFERROR(A1,99)']]);
const iferrorHF = hf.getCellValue({ sheet: sheetId, col: 1, row: 0 });
const iferrorOurs = runtime.fn_IFERROR(null, 99);
console.log('  HF:', iferrorHF);
console.log('  Ours:', iferrorOurs);
console.log('  Match:', iferrorHF === iferrorOurs);

console.log('\n=== XLOOKUP with error in lookup array ===');
console.log(
  'Counterexample: lookup_array=[#DIV/0!, FALSE, 0], return_array=[#N/A, FALSE, null], lookup="TRUE"',
);
// Clear sheet
for (let r = 0; r < 10; r++) {
  for (let c = 0; c < 10; c++) {
    hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
  }
}
setupCell(0, 0, { value: '#DIV/0!' });
setupCell(0, 1, false);
setupCell(0, 2, 0);
setupCell(1, 0, { value: '#N/A' });
setupCell(1, 1, false);
setupCell(1, 2, null);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=XLOOKUP("TRUE",A1:A3,B1:B3)']]);
const xlookupHF = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });
const xlookupOurs = runtime.fn_XLOOKUP(
  'TRUE',
  [[{ error: '#DIV/0!' }], [false], [0]],
  [[{ error: '#N/A' }], [false], [null]],
);
console.log('  HF:', xlookupHF);
console.log('  Ours:', xlookupOurs);

console.log('\n=== MATCH with error in lookup array ===');
console.log('Counterexample: lookup_array=[0, 1], lookup_value=false');
for (let r = 0; r < 10; r++) {
  for (let c = 0; c < 10; c++) {
    hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
  }
}
setupCell(0, 0, 0);
setupCell(0, 1, 1);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=MATCH(FALSE,A1:A2,0)']]);
const matchHF = hf.getCellValue({ sheet: sheetId, col: 1, row: 0 });
const matchOurs = runtime.fn_MATCH(false, [[0], [1]], 0);
console.log('  HF:', matchHF);
console.log('  Ours:', matchOurs);

console.log('\n=== INDEX out of range ===');
console.log(
  'Counterexample: array=[[0,0,"12"],[0],[false,0,0],[0,0],[{error:"#VALUE!"}]], row=3, col=9',
);
const indexArray = [[0, 0, '12'], [0], [false, 0, 0], [0, 0], [{ error: '#VALUE!' }]];
const indexOurs = runtime.fn_INDEX(toRuntimeValue(indexArray), 3, 9);
// Setup in HF
for (let r = 0; r < 10; r++) {
  for (let c = 0; c < 10; c++) {
    hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
  }
}
for (let r = 0; r < indexArray.length; r++) {
  for (let c = 0; c < indexArray[r].length; c++) {
    setupCell(c, r, indexArray[r][c]);
  }
}
hf.setCellContents({ sheet: sheetId, col: 10, row: 0 }, [['=INDEX(A1:C5,3,9)']]);
const indexHF = hf.getCellValue({ sheet: sheetId, col: 10, row: 0 });
console.log('  HF:', indexHF);
console.log('  Ours:', indexOurs);
