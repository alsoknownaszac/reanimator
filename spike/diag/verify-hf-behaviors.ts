/**
 * Verify HyperFormula behaviors for SUMIFS/COUNTIFS/MATCH/XLOOKUP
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
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[grid[r][c]]]);
    }
  }
  hf.setCellContents({ sheet: sheetId, col: 0, row: 9 }, [[formula]]);
  return hf.getCellValue({ sheet: sheetId, col: 0, row: 9 });
}

console.log('=== HyperFormula Behavior Verification ===\n');

// 1. COUNTIF with blank cells
console.log('1. COUNTIF blank handling:');
console.log('   COUNTIF([0, null, null], 0):', eval_('=COUNTIF(A1:A3,0)', [[0], [null], [null]]));
console.log('   COUNTIF([0, null, null], ""):', eval_('=COUNTIF(A1:A3,"")', [[0], [null], [null]]));
console.log(
  '   COUNTIF([null, null, null], 0):',
  eval_('=COUNTIF(A1:A3,0)', [[null], [null], [null]]),
);
console.log(
  '   COUNTIF([null, null, null], ""):',
  eval_('=COUNTIF(A1:A3,"")', [[null], [null], [null]]),
);

// 2. COUNTIFS with blank criteria
console.log('\n2. COUNTIFS blank handling:');
console.log('   COUNTIFS([0, null, 0], 0):', eval_('=COUNTIFS(A1:A3,0)', [[0], [null], [0]]));
console.log('   COUNTIFS([0, null, 0], ""):', eval_('=COUNTIFS(A1:A3,"")', [[0], [null], [0]]));
console.log('   COUNTIFS([null, null], ""):', eval_('=COUNTIFS(A1:A2,"")', [[null], [null]]));

// 3. SUMIFS with blank cells in sum_range
console.log('\n3. SUMIFS blank handling:');
console.log(
  '   SUMIFS([10,null,20], [1,1,1], 1):',
  eval_('=SUMIFS(A1:A3,B1:B3,1)', [
    [10, 1],
    [null, 1],
    [20, 1],
  ]),
);
console.log(
  '   SUMIFS([10,null,20], [null,null,null], ""):',
  eval_('=SUMIFS(A1:A3,B1:B3,"")', [
    [10, null],
    [null, null],
    [20, null],
  ]),
);

// 4. MATCH with wildcards
console.log('\n4. MATCH wildcard support (match_type=0):');
console.log(
  '   MATCH("a*c", ["abc","ABC","axc"], 0):',
  eval_('=MATCH("a*c",A1:A3,0)', [['abc'], ['ABC'], ['axc']]),
);
console.log(
  '   MATCH("A*C", ["abc","ABC","axc"], 0):',
  eval_('=MATCH("A*C",A1:A3,0)', [['abc'], ['ABC'], ['axc']]),
);
console.log(
  '   MATCH("a?c", ["abc","ABC","axc"], 0):',
  eval_('=MATCH("a?c",A1:A3,0)', [['abc'], ['ABC'], ['axc']]),
);
console.log(
  '   MATCH("a~*c", ["a*c","abc","axc"], 0):',
  eval_('=MATCH("a~*c",A1:A3,0)', [['a*c'], ['abc'], ['axc']]),
);

// 5. MATCH with boolean lookup
console.log('\n5. MATCH with boolean:');
console.log(
  '   MATCH(FALSE, [0, FALSE, 1], 0):',
  eval_('=MATCH(FALSE,A1:A3,0)', [[0], [false], [1]]),
);
console.log('   MATCH(TRUE, [1, TRUE, 0], 0):', eval_('=MATCH(TRUE,A1:A3,0)', [[1], [true], [0]]));

// 6. XLOOKUP with blanks
console.log('\n6. XLOOKUP blank handling:');
console.log(
  '   XLOOKUP(null, [1,null,3], ["a","b","c"]):',
  eval_('=XLOOKUP(C1,A1:A3,B1:B3)', [
    [1, 'a', null],
    [null, 'b', null],
    [3, 'c', null],
  ]),
);
console.log(
  '   XLOOKUP("", ["",1,2], ["a","b","c"]):',
  eval_('=XLOOKUP("",A1:A3,B1:B3)', [
    ['', 'a'],
    ['1', 'b'],
    ['2', 'c'],
  ]),
);

// 7. Error propagation in criteria range
console.log('\n7. Error in criteria range:');
const divByZero = '=1/0';
console.log('   COUNTIFS([1,#DIV/0!,3], 1):', eval_('=COUNTIFS(A1:A3,1)', [[1], [divByZero], [3]]));
console.log(
  '   SUMIFS([10,20,30], [1,#DIV/0!,1], 1):',
  eval_('=SUMIFS(A1:A3,B1:B3,1)', [
    [10, 1],
    [20, divByZero],
    [30, 1],
  ]),
);

hf.destroy();
