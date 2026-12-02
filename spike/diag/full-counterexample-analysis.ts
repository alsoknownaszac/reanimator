/**
 * Full counterexample analysis with actual values
 */
import HyperFormula from 'hyperformula';
import { loadRuntime } from '../../test/support/runtime-loader.ts';

const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });
const sheetName = hf.addSheet('Test');
const sheetId = hf.getSheetId(sheetName)!;
const runtime = loadRuntime();

function toRuntimeValue(v: any): any {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (
    typeof v === 'object' &&
    'value' in v &&
    typeof v.value === 'string' &&
    v.value.startsWith('#')
  ) {
    return { error: v.value };
  }
  if (Array.isArray(v)) {
    return v.map((row) => (Array.isArray(row) ? row.map(toRuntimeValue) : toRuntimeValue(row)));
  }
  return v;
}

function toPlain(v: any): any {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'object' && 'error' in v) return { value: v.error };
  if (Array.isArray(v)) {
    return v.map((row) => (Array.isArray(row) ? row.map(toPlain) : toPlain(row)));
  }
  return v;
}

function evalHF(formula: string, grid: any[][]): any {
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

console.log('=== Full Counterexample Analysis ===\n');

// 1. SUMIFS: [[[0]],[[false]],false]
console.log('1. SUMIFS: sumRange=[[0]], criteriaRange=[[false]], criteria=false');
const sumifs_grid = [[0, false]];
const sumifs_formula = '=SUMIFS(A1:A1,B1:B1,FALSE)';
const sumifs_hf = evalHF(sumifs_formula, sumifs_grid);
const sumifs_ours = toPlain(
  runtime.fn_SUMIFS(toRuntimeValue([[0]]), toRuntimeValue([[false]]), toRuntimeValue(false)),
);
console.log('   HF:', JSON.stringify(sumifs_hf));
console.log('   Ours:', JSON.stringify(sumifs_ours));
console.log(
  '   Verdict:',
  JSON.stringify(sumifs_hf) === JSON.stringify(sumifs_ours) ? 'MATCH' : 'MISMATCH',
);
console.log();

// 2. COUNTIFS: [[[{"value":"#DIV/0!"}]],1]
console.log('2. COUNTIFS: criteriaRange=[[#DIV/0!]], criteria=1');
const countifs_grid = [[{ value: '#DIV/0!' }]];
const countifs_formula = '=COUNTIFS(A1:A1,1)';
const countifs_hf = evalHF(countifs_formula, countifs_grid);
const countifs_ours = toPlain(
  runtime.fn_COUNTIFS(toRuntimeValue([[{ value: '#DIV/0!' }]]), toRuntimeValue(1)),
);
console.log('   HF:', JSON.stringify(countifs_hf));
console.log('   Ours:', JSON.stringify(countifs_ours));
console.log(
  '   Verdict:',
  JSON.stringify(countifs_hf) === JSON.stringify(countifs_ours) ? 'MATCH' : 'MISMATCH',
);
console.log();

// 3. INDEX: [[[{"value":"#DIV/0!"}]],1,2]
console.log('3. INDEX: array=[[#DIV/0!]], rowNum=1, colNum=2');
const index_grid = [[{ value: '#DIV/0!' }]];
const index_formula = '=INDEX(A1:A1,1,2)';
const index_hf = evalHF(index_formula, index_grid);
const index_ours = toPlain(
  runtime.fn_INDEX(toRuntimeValue([[{ value: '#DIV/0!' }]]), toRuntimeValue(1), toRuntimeValue(2)),
);
console.log('   HF:', JSON.stringify(index_hf));
console.log('   Ours:', JSON.stringify(index_ours));
console.log(
  '   Verdict:',
  JSON.stringify(index_hf) === JSON.stringify(index_ours) ? 'MATCH' : 'MISMATCH',
);
console.log();

// 4. MATCH: [[0],false]
console.log('4. MATCH: lookupArray=[0], lookupValue=false');
const match_grid = [[0]];
const match_formula = '=MATCH(FALSE,A1:A1,0)';
const match_hf = evalHF(match_formula, match_grid);
const match_ours = toPlain(
  runtime.fn_MATCH(toRuntimeValue(false), toRuntimeValue([[0]]), toRuntimeValue(0)),
);
console.log('   HF:', JSON.stringify(match_hf));
console.log('   Ours:', JSON.stringify(match_ours));
console.log(
  '   Verdict:',
  JSON.stringify(match_hf) === JSON.stringify(match_ours) ? 'MATCH' : 'MISMATCH',
);
console.log();

// 5. XLOOKUP: [[""],[""],{"value":"#DIV/0!"}]
console.log('5. XLOOKUP: lookupArray=[""], returnArray=[""], lookupValue=#DIV/0!');
const xlookup_grid = [['', '', { value: '#DIV/0!' }]];
const xlookup_formula = '=XLOOKUP(C1,A1:A1,B1:B1)';
const xlookup_hf = evalHF(xlookup_formula, xlookup_grid);
const xlookup_ours = toPlain(
  runtime.fn_XLOOKUP(
    toRuntimeValue({ value: '#DIV/0!' }),
    toRuntimeValue([['']]),
    toRuntimeValue([['']]),
  ),
);
console.log('   HF:', JSON.stringify(xlookup_hf));
console.log('   Ours:', JSON.stringify(xlookup_ours));
console.log(
  '   Verdict:',
  JSON.stringify(xlookup_hf) === JSON.stringify(xlookup_ours) ? 'MATCH' : 'MISMATCH',
);
console.log();

hf.destroy();
