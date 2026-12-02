#!/usr/bin/env tsx
import { HyperFormula } from 'hyperformula';
import * as runtime from '../src/domain/codegen/runtime.js';

const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });
const sheetName = hf.addSheet('Sheet1');
const sheetId = hf.getSheetId(sheetName)!;

function clearSheet() {
  const sheetSize = hf.getSheetDimensions(sheetId);
  for (let r = 0; r < sheetSize.height; r++) {
    for (let c = 0; c < sheetSize.width; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
}

function convertErrorObject(val: unknown): unknown {
  if (val && typeof val === 'object' && 'value' in val) {
    return { error: (val as { value: string }).value };
  }
  return val;
}

function convertArrayDeep(arr: unknown): unknown {
  if (Array.isArray(arr)) {
    return arr.map(convertArrayDeep);
  }
  return convertErrorObject(arr);
}

console.log('=== 1. IFERROR: [null, 0] ===');
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[null]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=IFERROR(A1,B1)']]);
const iferrorHF = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });
const iferrorOurs = runtime.fn_IFERROR(null, 0);
console.log('  HF:', iferrorHF, typeof iferrorHF);
console.log('  Ours:', iferrorOurs, typeof iferrorOurs);
console.log('  Match:', iferrorHF === iferrorOurs);

console.log(
  '\n=== 2. SUMIFS: sum_range=[[841997]], criteria_range=[[{error:"#DIV/0!"},null],[-0],[0],[{error:"#VALUE!"},0,false]], criteria=true ===',
);
// This looks malformed - let me try a simpler version
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[841997]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=1/0']]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=SUMIFS(A1:A1,B1:B1,TRUE)']]);
const sumifsHF = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });
const sumifsOurs = runtime.fn_SUMIFS([[841997]], [[{ error: '#DIV/0!' }]], true);
console.log('  Simplified: sum=[841997], criteria=[#DIV/0!], match TRUE');
console.log('  HF:', sumifsHF);
console.log('  Ours:', sumifsOurs);

console.log('\n=== 3. COUNTIFS: criteria_range=[[{error:"#N/A"},0,0],[0],[null]], criteria=0 ===');
// This is a 3-row range with varying column counts - let me normalize
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [['=NA()']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 2 }, [[null]]);
hf.setCellContents({ sheet: sheetId, col: 3, row: 0 }, [['=COUNTIFS(A1:C3,0)']]);
const countifsHF = hf.getCellValue({ sheet: sheetId, col: 3, row: 0 });
const countifsOurs = runtime.fn_COUNTIFS(
  [
    [{ error: '#N/A' }, 0, 0],
    [0, undefined, undefined],
    [null, undefined, undefined],
  ],
  0,
);
console.log('  HF:', countifsHF);
console.log('  Ours:', countifsOurs);

console.log('\n=== 4. AVERAGEIFS: (skipped - HF does not support) ===');

console.log(
  '\n=== 5. INDEX: array=[[0,0,"12"],[0],[false,0,0],[0,0],[{error:"#VALUE!"}]], row=3, col=9 ===',
);
// Known difference - we return #REF!, HF returns #NUM!
clearSheet();
const indexOurs = runtime.fn_INDEX(
  [[0, 0, '12'], [0], [false, 0, 0], [0, 0], [{ error: '#VALUE!' }]],
  3,
  9,
);
console.log('  Ours:', indexOurs);
console.log('  Known difference: HF returns #NUM!, Excel/we return #REF! per Microsoft docs');

console.log('\n=== 6. MATCH: lookup_array=[0,1], lookup_value=false, match_type=0 ===');
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[1]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=MATCH(FALSE,A1:A2,0)']]);
const matchHF = hf.getCellValue({ sheet: sheetId, col: 1, row: 0 });
const matchOurs = runtime.fn_MATCH(false, [[0], [1]], 0);
console.log('  HF:', matchHF);
console.log('  Ours:', matchOurs);
console.log('  Issue: Excel treats FALSE as 0 in numeric context');

console.log(
  '\n=== 7. XLOOKUP: lookup_array=[32819,"abc",0,"abc",6615," 7 ",{error:"#DIV/0!"},"abc"], return_array=[0,"abc",3,"12"], lookup_value={error:"#VALUE!"} ===',
);
// lookup_value is an error - should propagate
clearSheet();
const xlookupOurs = runtime.fn_XLOOKUP(
  { error: '#VALUE!' },
  [[32819], ['abc'], [0], ['abc'], [6615], [' 7 '], [{ error: '#DIV/0!' }], ['abc']],
  [[0], ['abc'], [3], ['12']],
);
console.log('  Ours:', xlookupOurs);
console.log('  Should be #VALUE! (error in lookup_value argument)');
// But the return_array only has 4 items for 8 lookup_array items - should be #VALUE! for length mismatch first
const xlookupOurs2 = runtime.fn_XLOOKUP(
  'abc',
  [[32819], ['abc'], [0], ['abc'], [6615], [' 7 '], [{ error: '#DIV/0!' }], ['abc']],
  [[0], ['abc'], [3], ['12']],
);
console.log('  With valid lookup_value:', xlookupOurs2);
console.log('  Should be #VALUE! (array length mismatch: 8 vs 4)');
