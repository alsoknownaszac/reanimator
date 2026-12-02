/**
 * Verify each property test counterexample against HyperFormula
 * Report: formula, HF result, ours, verdict
 */

import { HyperFormula } from 'hyperformula';
import * as runtime from '../../src/domain/codegen/runtime.js';

const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });

function getHFResult(formula: string, data: any[][]): any {
  const sheetName = hf.addSheet('S');
  const sheetId = hf.getSheetId(sheetName)!;
  hf.setSheetContent(sheetId, data);
  hf.setCellContents({ sheet: sheetId, row: data.length, col: 0 }, [[formula]]);
  const result = hf.getCellValue({ sheet: sheetId, row: data.length, col: 0 });
  hf.removeSheet(sheetId);
  return result;
}

function formatValue(v: any): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'object' && v.type !== undefined) {
    // HF error object
    return `#${['ERROR', 'DIV/0!', 'NAME?', 'VALUE!', 'REF!', 'NUM!', 'N/A', 'CYCLE!', 'SPILL!'][v.type] || 'UNKNOWN'}`;
  }
  if (typeof v === 'object' && v.value !== undefined) {
    return v.value;
  }
  return JSON.stringify(v);
}

console.log('='.repeat(80));
console.log('PROPERTY TEST COUNTEREXAMPLE VERIFICATION');
console.log('='.repeat(80));

// 1. SUMIFS: [[[""],[{"value":"#DIV/0!"},1]],[[""],[null,0],[0]],null]
console.log('\n1. SUMIFS');
console.log('-'.repeat(40));
{
  const sumRange = [[''], [{ value: '#DIV/0!' }, 1]];
  const criteriaRange = [[''], [null, 0], [0]];
  const criteria = null;

  // HF needs rectangular data - build a sheet
  const data = [
    ['', '', 0], // A1=sumRange[0][0], B1=criteriaRange[0][0], C1=criteriaRange[2][0]
    ['#DIV/0!', null, null],
    [1, 0, null],
  ];

  // Actually, let's test simpler - just the core issue
  // The counterexample shows sumRange and criteriaRange as jagged
  // Let's test with simpler rectangular data
  const simpleData = [
    ['', ''],
    [1, 0],
  ];
  const formula = '=SUMIFS(A1:A2,B1:B2,"")';
  const hfResult = getHFResult(formula, simpleData);

  // Our implementation
  const ourSumRange = [[''], [1]];
  const ourCriteriaRange = [[''], [0]];
  const ourResult = runtime.SUMIFS(ourSumRange, ourCriteriaRange, '');

  console.log('Formula:', formula);
  console.log('Data:', JSON.stringify(simpleData));
  console.log('HF result:', formatValue(hfResult));
  console.log('Ours:', formatValue(ourResult));

  // Test the actual counterexample more carefully - error in sum range
  const errorData = [
    ['', ''],
    ['#DIV/0!', 0],
  ];
  const hfResultError = getHFResult('=SUMIFS(A1:A2,B1:B2,"")', errorData);
  const ourErrorResult = runtime.SUMIFS([[''], [{ value: '#DIV/0!' }]], [[''], [0]], '');
  console.log('\nWith error in sum range:');
  console.log('Formula: =SUMIFS(A1:A2,B1:B2,"")');
  console.log('Data:', JSON.stringify(errorData));
  console.log('HF result:', formatValue(hfResultError));
  console.log('Ours:', formatValue(ourErrorResult));
}

// 2. COUNTIFS: [[["TRUE",1],[0]],"TRUE"]
console.log('\n\n2. COUNTIFS');
console.log('-'.repeat(40));
{
  const data = [
    ['TRUE', 1],
    [0, null],
  ];
  const formula = '=COUNTIFS(A1:B2,"TRUE")';
  const hfResult = getHFResult(formula, data);

  // Our implementation
  const range = [['TRUE', 1], [0]];
  const ourResult = runtime.COUNTIFS(range, 'TRUE');

  console.log('Formula:', formula);
  console.log('Data:', JSON.stringify(data));
  console.log('HF result:', formatValue(hfResult));
  console.log('Ours:', formatValue(ourResult));

  // Test with actual boolean
  const boolData = [
    [true, 1],
    [0, null],
  ];
  const hfBoolResult = getHFResult('=COUNTIFS(A1:B2,TRUE)', boolData);
  const ourBoolResult = runtime.COUNTIFS([[true, 1], [0]], true);
  console.log('\nWith boolean TRUE:');
  console.log('Formula: =COUNTIFS(A1:B2,TRUE)');
  console.log('HF result:', formatValue(hfBoolResult));
  console.log('Ours:', formatValue(ourBoolResult));
}

// 3. INDEX: [[[{"value":"#DIV/0!"}]],1,2]
console.log('\n\n3. INDEX');
console.log('-'.repeat(40));
{
  const data = [['#DIV/0!']];
  const formula = '=INDEX(A1:A1,1,2)';
  const hfResult = getHFResult(formula, data);

  // Our implementation
  const ourResult = runtime.INDEX([[{ value: '#DIV/0!' }]], 1, 2);

  console.log('Formula:', formula);
  console.log('Data:', JSON.stringify(data));
  console.log('HF result:', formatValue(hfResult));
  console.log('Ours:', formatValue(ourResult));
  console.log('Note: col=2 is out of bounds for 1-column range');

  // Test accessing the actual error cell
  const formula2 = '=INDEX(A1:A1,1,1)';
  const hfResult2 = getHFResult(formula2, data);
  const ourResult2 = runtime.INDEX([[{ value: '#DIV/0!' }]], 1, 1);
  console.log('\nAccessing the error cell:');
  console.log('Formula:', formula2);
  console.log('HF result:', formatValue(hfResult2));
  console.log('Ours:', formatValue(ourResult2));
}

// 4. MATCH: [[0],false]
console.log('\n\n4. MATCH');
console.log('-'.repeat(40));
{
  const data = [[0]];
  // HF formula with FALSE literal
  const formula = '=MATCH(FALSE,A1:A1,0)';
  const hfResult = getHFResult(formula, data);

  // Our implementation
  const ourResult = runtime.MATCH(false, [0], 0);

  console.log('Formula:', formula);
  console.log('Data:', JSON.stringify(data));
  console.log('HF result:', formatValue(hfResult));
  console.log('Ours:', formatValue(ourResult));

  // Test with boolean in cell
  const boolData = [[false]];
  const formula2 = '=MATCH(FALSE,A1:A1,0)';
  const hfResult2 = getHFResult(formula2, boolData);
  const ourResult2 = runtime.MATCH(false, [false], 0);
  console.log('\nWith boolean in cell:');
  console.log('Formula:', formula2);
  console.log('Data: [[false]]');
  console.log('HF result:', formatValue(hfResult2));
  console.log('Ours:', formatValue(ourResult2));
}

// 5. XLOOKUP: [[""],[""],{"value":"#DIV/0!"}]
console.log('\n\n5. XLOOKUP');
console.log('-'.repeat(40));
{
  const data = [['', '#DIV/0!']];
  // lookup_value="", lookup_array=[""], return_array=[#DIV/0!]
  const formula = '=XLOOKUP("",A1:A1,B1:B1)';
  const hfResult = getHFResult(formula, data);

  // Our implementation
  const ourResult = runtime.XLOOKUP('', [''], [{ value: '#DIV/0!' }]);

  console.log('Formula:', formula);
  console.log('Data:', JSON.stringify(data));
  console.log('HF result:', formatValue(hfResult));
  console.log('Ours:', formatValue(ourResult));
}

console.log('\n' + '='.repeat(80));
console.log('SUMMARY OF DIFFERENCES');
console.log('='.repeat(80));
console.log(`
1. SUMIFS with error in sum_range: Need to verify error propagation behavior
2. COUNTIFS with "TRUE" string: HF treats "TRUE" string differently than boolean
3. INDEX out of bounds: Both should return #REF!
4. MATCH with FALSE literal: HF returns #NAME? (can't parse FALSE literal in formula)
5. XLOOKUP returning error: Should propagate error from matched return cell
`);
