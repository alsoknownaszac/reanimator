/**
 * Check each property test counterexample against HyperFormula
 */
import HyperFormula from 'hyperformula';

const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });
const sheetName = hf.addSheet('Test');
const sheetId = hf.getSheetId(sheetName)!;

function eval_(formula: string, grid: any[][]): any {
  // Clear and set grid
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      let v = grid[r][c];
      // Convert error objects to formulas that produce those errors
      if (v && typeof v === 'object' && 'value' in v) {
        if (v.value === '#DIV/0!') v = '=1/0';
        else if (v.value === '#N/A') v = '=NA()';
        else if (v.value === '#VALUE!') v = '=VALUE("x")';
      }
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[v]]);
    }
  }
  hf.setCellContents({ sheet: sheetId, col: 0, row: 9 }, [[formula]]);
  const result = hf.getCellValue({ sheet: sheetId, col: 0, row: 9 });
  if (result && typeof result === 'object' && 'value' in result) {
    return { value: result.value };
  }
  return result;
}

console.log('=== Property Test Counterexample Analysis ===\n');

// 1. SUMIFS: [[[0]],[[false]],false]
console.log('1. SUMIFS: sumRange=[[0]], criteriaRange=[[false]], criteria=false');
console.log('   Formula: =SUMIFS(A1:A1,B1:B1,FALSE)');
const sumifs1 = eval_('=SUMIFS(A1:A1,B1:B1,FALSE)', [[0, false]]);
console.log('   HF result:', sumifs1);
console.log('   Analysis: HyperFormula treats FALSE literal as #NAME? error');
console.log();

// 2. COUNTIFS: [[[null]],0]
console.log('2. COUNTIFS: criteriaRange=[[null]], criteria=0');
console.log('   Formula: =COUNTIFS(A1:A1,0)');
const countifs1 = eval_('=COUNTIFS(A1:A1,0)', [[null]]);
console.log('   HF result:', countifs1);
console.log('   Expected: 0 (blank ≠ 0)');
console.log();

// 3. INDEX: [[[{"value":"#DIV/0!"}]],1,2]
console.log('3. INDEX: array=[[#DIV/0!]], rowNum=1, colNum=2');
console.log('   Formula: =INDEX(A1:A1,1,2)');
const index1 = eval_('=INDEX(A1:A1,1,2)', [[{ value: '#DIV/0!' }]]);
console.log('   HF result:', index1);
console.log('   Analysis: 1x1 array, requesting col 2 (out of bounds)');
console.log();

// 4. MATCH: [[0],false]
console.log('4. MATCH: lookupArray=[0], lookupValue=false');
console.log('   Formula: =MATCH(FALSE,A1:A1,0)');
const match1 = eval_('=MATCH(FALSE,A1:A1,0)', [[0]]);
console.log('   HF result:', match1);
console.log('   Analysis: HyperFormula returns #NAME? because FALSE is not recognized');
console.log();

// Let's also try with actual boolean values in cells
console.log('   With TRUE cell value: =MATCH(TRUE,A1:A1,0) where A1=TRUE');
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[true]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 9 }, [['=MATCH(A2,A1:A1,0)']]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[true]]);
const match2 = hf.getCellValue({ sheet: sheetId, col: 0, row: 9 });
console.log('   HF result:', match2);
console.log();

// 5. XLOOKUP: [[""],[""],{"value":"#DIV/0!"}]
console.log('5. XLOOKUP: lookupArray=[""], returnArray=[""], lookupValue=#DIV/0!');
console.log('   Formula: =XLOOKUP(C1,A1:A1,B1:B1) where C1=#DIV/0!');
const xlookup1 = eval_('=XLOOKUP(C1,A1:A1,B1:B1)', [['', '', { value: '#DIV/0!' }]]);
console.log('   HF result:', xlookup1);
console.log('   Analysis: Looking up an error value');
console.log();

// Additional check: MATCH with wildcard
console.log('6. MATCH with wildcard (Excel behavior verification needed):');
console.log('   Formula: =MATCH("a*c",A1:A3,0) with ["abc","ABC","axc"]');
const matchWild = eval_('=MATCH("a*c",A1:A3,0)', [['abc'], ['ABC'], ['axc']]);
console.log('   HF result:', matchWild);
console.log('   Note: HyperFormula does NOT support wildcards in MATCH');
console.log();

hf.destroy();
console.log('=== Analysis Summary ===');
console.log('Issues identified:');
console.log('1. HyperFormula does not recognize TRUE/FALSE literals in formulas (#NAME?)');
console.log('2. Our blank handling now matches HF (COUNTIFS([null],0)=0)');
console.log('3. INDEX out-of-bounds: We return #REF!, HF returns #NUM! (documented)');
console.log('4. MATCH boolean: HF treats formula FALSE as #NAME?, not boolean');
console.log('5. XLOOKUP with error lookup: Needs investigation');
console.log('6. HF does NOT support wildcards in MATCH (Excel does)');
