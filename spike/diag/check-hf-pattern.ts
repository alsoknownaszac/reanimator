/**
 * Check HF's pattern matching behavior
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('TestSheet');
const sheetId = hf.getSheetId(sheetName)!;

function test(formula: string, data: any[][]): any {
  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < 20; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
  for (let r = 0; r < data.length; r++) {
    for (let c = 0; c < (data[r]?.length || 0); c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[data[r][c]]]);
    }
  }
  hf.setCellContents({ sheet: sheetId, col: 0, row: data.length }, [[formula]]);
  return hf.getCellValue({ sheet: sheetId, col: 0, row: data.length });
}

console.log('HyperFormula pattern matching investigation');
console.log('='.repeat(50));

// Test what patterns match what
console.log('\nTesting COUNTIF with various patterns:');
console.log('COUNTIF(null,""):', test('=COUNTIF(A1:A1,"")', [[null]]));
console.log('COUNTIF("",""):', test('=COUNTIF(A1:A1,"")', [['']]));
console.log('COUNTIF("a",""):', test('=COUNTIF(A1:A1,"")', [['a']]));

console.log('\nTesting COUNTIF with "m=" pattern:');
console.log('COUNTIF(null,"m="):', test('=COUNTIF(A1:A1,"m=")', [[null]]));
console.log('COUNTIF("","m="):', test('=COUNTIF(A1:A1,"m=")', [['']]));
console.log('COUNTIF("m=","m="):', test('=COUNTIF(A1:A1,"m=")', [['m=']]));
console.log('COUNTIF("m","m="):', test('=COUNTIF(A1:A1,"m=")', [['m']]));

console.log('\nIs "m=" some kind of pattern in HF?');
console.log('COUNTIF(null,"x="):', test('=COUNTIF(A1:A1,"x=")', [[null]]));
console.log('COUNTIF(null,"="):', test('=COUNTIF(A1:A1,"=")', [[null]]));
console.log('COUNTIF(null,"<>"):', test('=COUNTIF(A1:A1,"<>")', [[null]]));

// Aha! Is "=" by itself a pattern?
console.log('\nTesting just "=" as criteria:');
console.log('COUNTIF(null,"="):', test('=COUNTIF(A1:A1,"=")', [[null]]));
console.log('COUNTIF("","="):', test('=COUNTIF(A1:A1,"=")', [['']]));
console.log('COUNTIF("a","="):', test('=COUNTIF(A1:A1,"=")', [['a']]));

// What about anything ending in =?
console.log('\nAnything ending in "=" matches null?');
console.log('COUNTIF(null,"abc="):', test('=COUNTIF(A1:A1,"abc=")', [[null]]));
console.log('COUNTIF("","abc="):', test('=COUNTIF(A1:A1,"abc=")', [['']]));

// Oh wait - maybe it's a comparison operator?
// In COUNTIF, criteria like ">5" means greater than 5
// Maybe "m=" is being parsed as "equals m" but failing?
console.log('\nIs this operator parsing?');
console.log('COUNTIF(5,"=5"):', test('=COUNTIF(A1:A1,"=5")', [[5]]));
console.log('COUNTIF(5,">3"):', test('=COUNTIF(A1:A1,">3")', [[5]]));
console.log('COUNTIF("m","=m"):', test('=COUNTIF(A1:A1,"=m")', [['m']]));

// I see - "m=" might be parsed as "= m" (equals to value "m") but the space handling is weird
// Let's check if HF treats strings ending in = specially
console.log('\nChecking if trailing = is an operator:');
console.log('COUNTIF("test","test="):', test('=COUNTIF(A1:A1,"test=")', [['test']]));
console.log('COUNTIF("test","=test"):', test('=COUNTIF(A1:A1,"=test")', [['test']]));

// The issue is probably that "m=" is being parsed as operator "=" with value "m"
// and that fails to match anything, counting only blanks by mistake
// Or HF has a bug where unparseable criteria match blanks
