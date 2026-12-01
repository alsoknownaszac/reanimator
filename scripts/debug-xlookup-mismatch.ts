import { HyperFormula } from 'hyperformula';
import { loadRuntime } from '../test/support/runtime-loader.js';

const runtime = loadRuntime();

// Counterexample: [[{"value":"#DIV/0!"},false,0],[{"value":"#N/A"},false,null],"TRUE"]
// This means:
// lookup_array = [[{"value":"#DIV/0!"},false,0],[{"value":"#N/A"},false,null]]
// return_array = same
// lookup_value = "TRUE"

const lookup_array = [
  [{ error: '#DIV/0!' }, false, 0],
  [{ error: '#N/A' }, false, null],
];
const return_array = lookup_array;
const lookup_value = 'TRUE';

console.log('Our implementation:');
const ourResult = runtime.fn_XLOOKUP(lookup_value, lookup_array, return_array);
console.log(' ', ourResult);

console.log('\nHyperFormula:');
const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });
const sheetName = hf.addSheet('Sheet1');
const sheetId = hf.getSheetId(sheetName)!;

// Set up data
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[{ error: '#DIV/0!' }]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[false]]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[{ error: '#N/A' }]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 1 }, [[false]]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 1 }, [[null]]);

// XLOOKUP("TRUE", A1:C2, A1:C2)
hf.setCellContents({ sheet: sheetId, col: 4, row: 0 }, [['=XLOOKUP("TRUE", A1:C2, A1:C2)']]);

const hfResult = hf.getCellValue({ sheet: sheetId, col: 4, row: 0 });
console.log(' ', hfResult);

console.log('\nMatch?', JSON.stringify(ourResult) === JSON.stringify(hfResult));
