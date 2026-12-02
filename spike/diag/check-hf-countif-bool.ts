/**
 * Deep investigation of HF COUNTIF boolean handling
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetId = hf.getSheetId(hf.addSheet('S'))!;

function test(formula: string, data: any[][]): any {
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
  for (let r = 0; r < data.length; r++) {
    for (let c = 0; c < data[r].length; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[data[r][c]]]);
    }
  }
  hf.setCellContents({ sheet: sheetId, col: 5, row: 5 }, [[formula]]);
  return hf.getCellValue({ sheet: sheetId, col: 5, row: 5 });
}

console.log('HF COUNTIF boolean coercion investigation');
console.log('='.repeat(50));

console.log('\n1. Direct comparison:');
console.log('  =TRUE="TRUE":', test('=A1="TRUE"', [[true]]));
console.log('  =FALSE="FALSE":', test('=A1="FALSE"', [[false]]));
console.log('  ="TRUE"=TRUE:', test('=A1=TRUE', [['TRUE']])); // HF #NAME?

console.log('\n2. COUNTIF with boolean cell:');
console.log('  COUNTIF(true,"TRUE"):', test('=COUNTIF(A1,"TRUE")', [[true]]));
console.log('  COUNTIF(true,"true"):', test('=COUNTIF(A1,"true")', [[true]]));
console.log('  COUNTIF(true,"TrUe"):', test('=COUNTIF(A1,"TrUe")', [[true]]));
console.log('  COUNTIF(false,"FALSE"):', test('=COUNTIF(A1,"FALSE")', [[false]]));
console.log('  COUNTIF(false,"false"):', test('=COUNTIF(A1,"false")', [[false]]));

console.log('\n3. COUNTIF with string cell:');
console.log('  COUNTIF("TRUE","TRUE"):', test('=COUNTIF(A1,"TRUE")', [['TRUE']]));
console.log('  COUNTIF("true","TRUE"):', test('=COUNTIF(A1,"TRUE")', [['true']]));
console.log('  COUNTIF("TRUE",true):', test('=COUNTIF(A1,TRUE)', [['TRUE']])); // HF #NAME?

console.log('\n4. COUNTIF boolean to boolean:');
console.log('  COUNTIF(true,TRUE):', test('=COUNTIF(A1,TRUE)', [[true]])); // HF #NAME?
console.log('  COUNTIF(true,1):', test('=COUNTIF(A1,1)', [[true]]));
console.log('  COUNTIF(false,0):', test('=COUNTIF(A1,0)', [[false]]));

console.log('\n5. HF type coercion summary:');
console.log('  HF matches boolean true to string "TRUE" (case-insensitive)');
console.log('  HF cannot parse TRUE/FALSE literals in formulas (#NAME?)');
console.log('  Direct = comparison is strict (true ≠ "TRUE")');
