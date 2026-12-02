import { loadRuntime } from '../test/support/runtime-loader.js';
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../src/test-support/oracle.js';

const runtime = loadRuntime();

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('Test');
const sheetId = hf.getSheetId(sheetName)!;

// NPV counterexample: rate close to -1
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[100]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[200]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=NPV(-0.5,A1:A2)']]);
console.log('NPV(-0.5, [100,200]) HF:', hf.getCellValue({ sheet: sheetId, col: 1, row: 0 }));

// Our NPV
const npvResult = runtime.fn_NPV(-0.5, [[100], [200]]);
console.log('NPV(-0.5, [[100],[200]]) ours:', npvResult);

// IRR [0,5,-5]
hf.setCellContents({ sheet: sheetId, col: 0, row: 2 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 3 }, [[5]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 4 }, [[-5]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 2 }, [['=IRR(A3:A5)']]);
console.log('IRR([0,5,-5]) HF:', hf.getCellValue({ sheet: sheetId, col: 1, row: 2 }));

// Our IRR
const irrResult = runtime.fn_IRR([[0], [5], [-5]]);
console.log('IRR([[0],[5],[-5]]) ours:', irrResult);

// IFS("", false, 1, 0)
hf.setCellContents({ sheet: sheetId, col: 0, row: 5 }, [['=""']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 5 }, [['=FALSE()']]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 5 }, [[1]]);
hf.setCellContents({ sheet: sheetId, col: 3, row: 5 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 4, row: 5 }, [['=IF(A6,B6,IF(C6,D6,NA()))']]);
console.log('IF("",false,IF(1,0,NA())) HF:', hf.getCellValue({ sheet: sheetId, col: 4, row: 5 }));

// Our IFS
const ifsResult = runtime.fn_IFS('', false, 1, 0);
console.log('IFS("", false, 1, 0) ours:', ifsResult);
