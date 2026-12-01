import { HyperFormula } from 'hyperformula';
import { ORACLE_CONFIG } from '../src/test-support/oracle.js';
import { loadRuntime } from '../test/support/runtime-loader.js';

const runtime = loadRuntime();
const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('TestSheet');
const sheetId = hf.getSheetId(sheetName)!;

// Counterexample: [[{"value":"#DIV/0!"},false,0],[{"value":"#N/A"},false,null],"TRUE"]
const lookupArr = [{ value: '#DIV/0!' }, false, 0];
const returnArr = [{ value: '#N/A' }, false, null];
const lookupValue = 'TRUE';

// Convert to column arrays as the test does
const len = Math.min(lookupArr.length, returnArr.length);
const lookupArray = lookupArr.slice(0, len).map((v) => [v]);
const returnArray = returnArr.slice(0, len).map((v) => [v]);

console.log('lookupArray:', JSON.stringify(lookupArray));
console.log('returnArray:', JSON.stringify(returnArray));

// Now setup HyperFormula grid - this is where conversion should happen
const grid = lookupArray.map((row, i) => [...row, ...returnArray[i]]);

console.log('\nGrid before conversion:', JSON.stringify(grid));

// The evaluateHF function should convert errors
// Let me manually set it up
for (let r = 0; r < grid.length; r++) {
  for (let c = 0; c < grid[r].length; c++) {
    const v = grid[r][c];
    let cellValue: any;

    if (v === null || v === undefined) {
      cellValue = null;
    } else if (typeof v === 'object' && 'value' in v) {
      // Error - use formula
      if (v.value === '#DIV/0!') cellValue = '=1/0';
      else if (v.value === '#N/A') cellValue = '=NA()';
      else cellValue = v.value;
    } else {
      cellValue = v;
    }

    console.log(`Setting [${r},${c}] = ${JSON.stringify(cellValue)}`);
    hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[cellValue]]);
  }
}

// Now try XLOOKUP
hf.setCellContents({ sheet: sheetId, col: 10, row: 10 }, [['=XLOOKUP("TRUE", A1:A3, B1:B3)']]);
const hfResult = hf.getCellValue({ sheet: sheetId, col: 10, row: 10 });
console.log('\nHF XLOOKUP result:', hfResult);

// Our implementation
function toRuntimeValue(v: any): any {
  if (v === null) return null;
  if (typeof v === 'object' && 'value' in v) return { error: v.value };
  return v;
}

const ourResult = runtime.fn_XLOOKUP(
  toRuntimeValue(lookupValue),
  lookupArray.map((row) => row.map(toRuntimeValue)),
  returnArray.map((row) => row.map(toRuntimeValue)),
);

console.log('Our XLOOKUP result:', ourResult);
