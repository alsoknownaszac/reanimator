/**
 * Verify each property test counterexample - using same setup as tests
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../../test/support/runtime-loader.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('TestSheet');
const sheetId = hf.getSheetId(sheetName)!;
const runtime = loadRuntime();

function evaluateHF(formula: string, values: any[][]): any {
  // Clear test area
  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < 20; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
  // Set values with correct type representation
  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < (values[r]?.length || 0); c++) {
      let val = values[r][c];
      // Handle error objects
      if (
        val &&
        typeof val === 'object' &&
        'value' in val &&
        typeof val.value === 'string' &&
        val.value.startsWith('#')
      ) {
        val = `=${val.value.replace('#', '').replace('!', '').replace('?', '')}()`;
      }
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[val]]);
    }
  }
  // Set formula in cell below the data
  const formulaRow = values.length;
  hf.setCellContents({ sheet: sheetId, col: 0, row: formulaRow }, [[formula]]);
  return hf.getCellValue({ sheet: sheetId, col: 0, row: formulaRow });
}

function toRuntimeValue(v: any): any {
  if (Array.isArray(v)) return v.map(toRuntimeValue);
  if (v && typeof v === 'object' && 'value' in v) return { value: v.value };
  return v;
}

function toPlain(v: any): any {
  if (Array.isArray(v)) return v.map(toPlain);
  if (v && typeof v === 'object' && 'error' in v) return { value: v.error };
  return v;
}

function formatVal(v: any): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'object' && 'type' in v) {
    // HF error
    return `HF-Error(type=${v.type})`;
  }
  if (typeof v === 'object' && 'value' in v) return v.value;
  return JSON.stringify(v);
}

console.log('='.repeat(80));
console.log('COUNTEREXAMPLE ANALYSIS');
console.log('='.repeat(80));

// 1. SUMIFS: [[[""],[{"value":"#DIV/0!"},1]],[[""],[null,0],[0]],null]
console.log('\n1. SUMIFS');
console.log('Counterexample: [[[""],[{"value":"#DIV/0!"},1]],[[""],[null,0],[0]],null]');
{
  const sumRange = [[''], [{ value: '#DIV/0!' }, 1]];
  const criteriaRange = [[''], [null, 0], [0]];
  const criteria = null;

  // Normalize ranges to same shape (as test does)
  const rows = Math.min(sumRange.length, criteriaRange.length);
  const cols = Math.min(sumRange[0]?.length || 0, criteriaRange[0]?.length || 0);
  const sr = sumRange.slice(0, rows).map((r) => r.slice(0, cols));
  const cr = criteriaRange.slice(0, rows).map((r) => r.slice(0, cols));

  console.log('Normalized sumRange:', JSON.stringify(sr));
  console.log('Normalized criteriaRange:', JSON.stringify(cr));
  console.log('Criteria:', criteria);

  // Build grid: sum_range cols then criteria_range cols
  const grid = sr.map((row, r) => [...row, ...cr[r]]);
  console.log('Grid:', JSON.stringify(grid));

  const sumRangeRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;
  const criteriaRangeRef = `${String.fromCharCode(64 + cols + 1)}1:${String.fromCharCode(64 + cols * 2)}${rows}`;
  const formula = `=SUMIFS(${sumRangeRef},${criteriaRangeRef},)`; // null criteria

  console.log('Formula:', formula);
  const hfResult = evaluateHF(formula, grid);
  console.log('HF result:', formatVal(hfResult));

  const ourResult = toPlain(
    runtime.fn_SUMIFS(toRuntimeValue(sr), toRuntimeValue(cr), toRuntimeValue(criteria)),
  );
  console.log('Our result:', formatVal(ourResult));
}

// 2. COUNTIFS: [[["TRUE",1],[0]],"TRUE"]
console.log('\n\n2. COUNTIFS');
console.log('Counterexample: [[["TRUE",1],[0]],"TRUE"]');
{
  const criteriaRange = [['TRUE', 1], [0]];
  const criteria = 'TRUE';

  const rows = criteriaRange.length;
  const cols = criteriaRange[0]?.length || 0;
  const criteriaRangeRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;

  console.log('Range:', JSON.stringify(criteriaRange));
  console.log('Criteria:', criteria);

  const formula = `=COUNTIFS(${criteriaRangeRef},"TRUE")`;
  console.log('Formula:', formula);

  const hfResult = evaluateHF(formula, criteriaRange);
  console.log('HF result:', formatVal(hfResult));

  const ourResult = toPlain(
    runtime.fn_COUNTIFS(toRuntimeValue(criteriaRange), toRuntimeValue(criteria)),
  );
  console.log('Our result:', formatVal(ourResult));
}

// 3. INDEX: [[[{"value":"#DIV/0!"}]],1,2]
console.log('\n\n3. INDEX');
console.log('Counterexample: [[[{"value":"#DIV/0!"}]],1,2]');
{
  const array = [[{ value: '#DIV/0!' }]];
  const rowNum = 1;
  const colNum = 2;

  const rows = array.length;
  const cols = array[0]?.length || 0;
  const arrayRef = `A1:${String.fromCharCode(64 + cols)}${rows}`;

  console.log('Array:', JSON.stringify(array));
  console.log('rowNum:', rowNum, 'colNum:', colNum);

  const formula = `=INDEX(${arrayRef},${rowNum},${colNum})`;
  console.log('Formula:', formula);

  const hfResult = evaluateHF(formula, array);
  console.log('HF result:', formatVal(hfResult));

  const ourResult = toPlain(runtime.fn_INDEX(toRuntimeValue(array), rowNum, colNum));
  console.log('Our result:', formatVal(ourResult));
}

// 4. MATCH: [[0],false]
console.log('\n\n4. MATCH');
console.log('Counterexample: [[0],false]');
{
  const array = [0];
  const lookupVal = false;

  const lookupArray = array.map((v) => [v]);
  const rows = lookupArray.length;
  const arrayRef = `A1:A${rows}`;

  console.log('Array:', JSON.stringify(lookupArray));
  console.log('lookupVal:', lookupVal);

  const formula = `=MATCH(FALSE,${arrayRef},0)`;
  console.log('Formula:', formula);

  const hfResult = evaluateHF(formula, lookupArray);
  console.log('HF result:', formatVal(hfResult));

  const ourResult = toPlain(
    runtime.fn_MATCH(toRuntimeValue(lookupVal), toRuntimeValue(lookupArray), 0),
  );
  console.log('Our result:', formatVal(ourResult));

  // Additional test: Does HF recognize boolean literals?
  console.log('\nAdditional: Does HF recognize TRUE/FALSE?');
  const formula2 = '=IF(TRUE,1,0)';
  const hfResult2 = evaluateHF(formula2, [[0]]);
  console.log('=IF(TRUE,1,0) →', formatVal(hfResult2));
}

// 5. XLOOKUP: [[""],[""],{"value":"#DIV/0!"}]
console.log('\n\n5. XLOOKUP');
console.log('Counterexample: [[""],[""],{"value":"#DIV/0!"}]');
{
  const lookupArr = [''];
  const returnArr = [''];
  const lookupVal = { value: '#DIV/0!' };

  const len = Math.min(lookupArr.length, returnArr.length);
  const la = lookupArr.slice(0, len);
  const ra = returnArr.slice(0, len);

  const lookupArray = la.map((v) => [v]);
  const returnArray = ra.map((v) => [v]);

  console.log('lookupArray:', JSON.stringify(lookupArray));
  console.log('returnArray:', JSON.stringify(returnArray));
  console.log('lookupVal:', JSON.stringify(lookupVal));

  const grid = lookupArray.map((row, i) => [...row, ...returnArray[i]]);
  console.log('Grid:', JSON.stringify(grid));

  const formula = `=XLOOKUP(DIV0(),A1:A${len},B1:B${len})`; // NA() for error
  console.log('Formula:', formula);

  const hfResult = evaluateHF(formula, grid);
  console.log('HF result:', formatVal(hfResult));

  const ourResult = toPlain(
    runtime.fn_XLOOKUP(
      toRuntimeValue(lookupVal),
      toRuntimeValue(lookupArray),
      toRuntimeValue(returnArray),
    ),
  );
  console.log('Our result:', formatVal(ourResult));
}

console.log('\n' + '='.repeat(80));
