/**
 * Check COUNTIFS with string "TRUE" in cell and criteria
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../../test/support/runtime-loader.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetId = hf.getSheetId(hf.addSheet('S'))!;
const runtime = loadRuntime();

// Counterexample: [[[""],["TRUE"],[0]],"TRUE"]
// This is a 3x1 range: [[""], ["TRUE"], [0]] with criteria "TRUE"
const range = [[''], ['TRUE'], [0]];
const criteria = 'TRUE';

console.log('Range:', JSON.stringify(range));
console.log('Criteria:', JSON.stringify(criteria));

// Set up HF - note evaluateHF wraps strings in ="..."
for (let r = 0; r < 3; r++) {
  const v = range[r][0];
  if (typeof v === 'string') {
    hf.setCellContents({ sheet: sheetId, row: r, col: 0 }, [[`="${v}"`]]);
  } else {
    hf.setCellContents({ sheet: sheetId, row: r, col: 0 }, [[v]]);
  }
}

hf.setCellContents({ sheet: sheetId, row: 5, col: 0 }, [['=COUNTIFS(A1:A3,"TRUE")']]);
const hfResult = hf.getCellValue({ sheet: sheetId, row: 5, col: 0 });
console.log('HF result:', hfResult);

// Our result
const ourResult = runtime.fn_COUNTIFS(
  range.map((r) => r),
  criteria,
);
console.log('Our result:', ourResult);

// Check what HF sees in each cell
console.log('\nHF cell values:');
for (let r = 0; r < 3; r++) {
  const val = hf.getCellValue({ sheet: sheetId, row: r, col: 0 });
  console.log(`  A${r + 1}:`, val);
}

// What does empty string match?
hf.setCellContents({ sheet: sheetId, row: 6, col: 0 }, [['=COUNTIF(A1:A1,"TRUE")']]);
console.log('\nCOUNTIF(empty,"TRUE"):', hf.getCellValue({ sheet: sheetId, row: 6, col: 0 }));
