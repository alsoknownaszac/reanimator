/**
 * Check COUNTIFS with boolean and string "TRUE"
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../../test/support/runtime-loader.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetId = hf.getSheetId(hf.addSheet('S'))!;
const runtime = loadRuntime();

// Counterexample: [[[0,true]],"TRUE"]
const range = [[0, true]];
const criteria = 'TRUE';

// Set up HF
hf.setCellContents({ sheet: sheetId, row: 0, col: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, row: 0, col: 1 }, [[true]]);
hf.setCellContents({ sheet: sheetId, row: 2, col: 0 }, [['=COUNTIFS(A1:B1,"TRUE")']]);

const hfResult = hf.getCellValue({ sheet: sheetId, row: 2, col: 0 });
console.log('HF result:', hfResult);

// Our result
const ourResult = runtime.fn_COUNTIFS([[0, true]], 'TRUE');
console.log('Our result:', ourResult);

// Detail - does HF match boolean to string "TRUE"?
hf.setCellContents({ sheet: sheetId, row: 3, col: 0 }, [['=COUNTIF(B1,"TRUE")']]);
const hfDetail = hf.getCellValue({ sheet: sheetId, row: 3, col: 0 });
console.log('COUNTIF(B1,"TRUE") where B1=true:', hfDetail);

// What about comparing true to TRUE string directly?
hf.setCellContents({ sheet: sheetId, row: 4, col: 0 }, [['=B1="TRUE"']]);
const hfCompare = hf.getCellValue({ sheet: sheetId, row: 4, col: 0 });
console.log('B1="TRUE" where B1=true:', hfCompare);

// What about =TRUE?
hf.setCellContents({ sheet: sheetId, row: 5, col: 0 }, [['=COUNTIF(B1,TRUE)']]);
const hfLiteral = hf.getCellValue({ sheet: sheetId, row: 5, col: 0 });
console.log('COUNTIF(B1,TRUE) where B1=true:', hfLiteral);
