import { HyperFormula } from 'hyperformula';
import { ORACLE_CONFIG } from '../src/test-support/oracle.js';
import { loadRuntime } from '../test/support/runtime-loader.js';

const runtime = loadRuntime();
const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('TestSheet');
const sheetId = hf.getSheetId(sheetName)!;

function clearSheet() {
  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < 20; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
}

function toRuntimeValue(v: any): any {
  if (v === null) return null;
  if (typeof v === 'object' && 'value' in v) return { error: v.value };
  if (Array.isArray(v))
    return v.map((row) => (Array.isArray(row) ? row.map(toRuntimeValue) : toRuntimeValue(row)));
  return v;
}

console.log('=== 1. IFERROR(blank, 99) ===');
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[null]]); // A1 blank
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=IFERROR(A1,99)']]);
const iferrorHF = hf.getCellValue({ sheet: sheetId, col: 1, row: 0 });
const iferrorOurs = runtime.fn_IFERROR(null, 99);
console.log('Formula: =IFERROR(A1, 99) where A1 is blank');
console.log('  HF result:', iferrorHF);
console.log('  Our result:', iferrorOurs);
console.log(
  '  Verdict:',
  iferrorHF === 0 && iferrorOurs === null
    ? 'OUR BUG - should return blank (displays as 0)'
    : 'MATCH',
);

console.log('\n=== 2. XLOOKUP with error in lookup array ===');
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [['=1/0']]); // A1: #DIV/0!
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[false]]); // A2: FALSE
hf.setCellContents({ sheet: sheetId, col: 0, row: 2 }, [[0]]); // A3: 0
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=NA()']]); // B1: #N/A
hf.setCellContents({ sheet: sheetId, col: 1, row: 1 }, [[false]]); // B2: FALSE
hf.setCellContents({ sheet: sheetId, col: 1, row: 2 }, [[null]]); // B3: blank
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=XLOOKUP("TRUE",A1:A3,B1:B3)']]);
const xlookupHF = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });
const xlookupOurs = runtime.fn_XLOOKUP(
  'TRUE',
  [[{ error: '#DIV/0!' }], [false], [0]],
  [[{ error: '#N/A' }], [false], [null]],
);
console.log('Formula: =XLOOKUP("TRUE", A1:A3, B1:B3) where A1=#DIV/0!, A2=FALSE, A3=0');
console.log('  HF result:', xlookupHF);
console.log('  Our result:', xlookupOurs);
console.log(
  '  Verdict:',
  typeof xlookupHF === 'object' && xlookupHF.value === '#N/A'
    ? 'OUR BUG - should skip errors and return #N/A (not found)'
    : 'check',
);

console.log('\n=== 3. MATCH with FALSE looking in [0, 1] ===');
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[1]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=MATCH(FALSE,A1:A2,0)']]);
const matchHF = hf.getCellValue({ sheet: sheetId, col: 1, row: 0 });
const matchOurs = runtime.fn_MATCH(false, [[0], [1]], 0);
console.log('Formula: =MATCH(FALSE, A1:A2, 0) where A1=0, A2=1');
console.log('  HF result:', matchHF);
console.log('  Our result:', matchOurs);
console.log('  Note: FALSE coerces to 0 in Excel. 0 is in A1, so position 1.');

console.log('\n=== 4. INDEX out of range ===');
clearSheet();
// Set up 5x3 array with varying column lengths
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['12']]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 2 }, [[false]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 2 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 2 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 3 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 3 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 4 }, [['=VALUE("x")']]);
hf.setCellContents({ sheet: sheetId, col: 10, row: 0 }, [['=INDEX(A1:C5,3,9)']]);
const indexHF = hf.getCellValue({ sheet: sheetId, col: 10, row: 0 });
const indexOurs = runtime.fn_INDEX(
  [[0, 0, '12'], [0], [false, 0, 0], [0, 0], [{ error: '#VALUE!' }]],
  3,
  9,
);
console.log('Formula: =INDEX(A1:C5, 3, 9) - col 9 is out of range');
console.log('  HF result:', indexHF);
console.log('  Our result:', indexOurs);

console.log('\n=== 5. SUMIFS with errors ===');
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[10]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [['=1/0']]); // #DIV/0!
hf.setCellContents({ sheet: sheetId, col: 0, row: 2 }, [[30]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['A']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 1 }, [['=1/0']]); // #DIV/0!
hf.setCellContents({ sheet: sheetId, col: 1, row: 2 }, [['A']]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=SUMIFS(A1:A3,B1:B3,"A")']]);
const sumifsHF = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });
const sumifsOurs = runtime.fn_SUMIFS(
  [[10], [{ error: '#DIV/0!' }], [30]],
  [[' A'], [{ error: '#DIV/0!' }], ['A']],
  'A',
);
console.log('Formula: =SUMIFS(A1:A3, B1:B3, "A") where row 2 has errors');
console.log('  HF result:', sumifsHF);
console.log('  Our result:', sumifsOurs);

console.log('\n=== 6. COUNTIFS with errors ===');
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [['=1/0']]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 2 }, [['ABC']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=COUNTIFS(A1:A3,-10)']]);
const countifsHF = hf.getCellValue({ sheet: sheetId, col: 1, row: 0 });
const countifsOurs = runtime.fn_COUNTIFS([[0], [{ error: '#DIV/0!' }], ['ABC']], -10);
console.log('Formula: =COUNTIFS(A1:A3, -10) where A2 has #DIV/0!');
console.log('  HF result:', countifsHF);
console.log('  Our result:', countifsOurs);

console.log('\n=== 7. AVERAGEIFS with errors ===');
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[10]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[20]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 2 }, [[30]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['A']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 1 }, [['=1/0']]); // #DIV/0!
hf.setCellContents({ sheet: sheetId, col: 1, row: 2 }, [['A']]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=AVERAGEIFS(A1:A3,B1:B3,"A")']]);
const averageifsHF = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });
const averageifsOurs = runtime.fn_AVERAGEIFS(
  [[10], [20], [30]],
  [['A'], [{ error: '#DIV/0!' }], ['A']],
  'A',
);
console.log('Formula: =AVERAGEIFS(A1:A3, B1:B3, "A") where B2 has #DIV/0!');
console.log('  HF result:', averageifsHF);
console.log('  Our result:', averageifsOurs);
