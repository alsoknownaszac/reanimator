/**
 * Verify our implementation matches HyperFormula behaviors
 */
import * as runtime from '../../src/domain/codegen/runtime.ts';

function run(name: string, ourResult: any): void {
  const display =
    ourResult && typeof ourResult === 'object' && 'error' in ourResult
      ? ourResult.error
      : ourResult;
  console.log(`   ${name}:`, display);
}

console.log('=== Our Implementation Behavior Verification ===\n');

// 1. COUNTIF with blank cells
console.log('1. COUNTIF blank handling (HF: 1, 2, 0, 3):');
run('COUNTIF([0, null, null], 0)', runtime.fn_COUNTIF([[0], [null], [null]], 0));
run('COUNTIF([0, null, null], "")', runtime.fn_COUNTIF([[0], [null], [null]], ''));
run('COUNTIF([null, null, null], 0)', runtime.fn_COUNTIF([[null], [null], [null]], 0));
run('COUNTIF([null, null, null], "")', runtime.fn_COUNTIF([[null], [null], [null]], ''));

// 2. COUNTIFS with blank criteria
console.log('\n2. COUNTIFS blank handling (HF: 2, 1, 2):');
run('COUNTIFS([0, null, 0], 0)', runtime.fn_COUNTIFS([[0], [null], [0]], 0));
run('COUNTIFS([0, null, 0], "")', runtime.fn_COUNTIFS([[0], [null], [0]], ''));
run('COUNTIFS([null, null], "")', runtime.fn_COUNTIFS([[null], [null]], ''));

// 3. SUMIFS with blank cells in sum_range
console.log('\n3. SUMIFS blank handling (HF: 30, 30):');
run(
  'SUMIFS([10,null,20], [1,1,1], 1)',
  runtime.fn_SUMIFS([[10], [null], [20]], [[1], [1], [1]], 1),
);
run(
  'SUMIFS([10,null,20], [null,null,null], "")',
  runtime.fn_SUMIFS([[10], [null], [20]], [[null], [null], [null]], ''),
);

// 4. Error in criteria range
console.log('\n4. Error in criteria range (HF: 1, 40):');
const divZeroErr = { error: '#DIV/0!' };
run('COUNTIFS([1,#DIV/0!,3], 1)', runtime.fn_COUNTIFS([[1], [divZeroErr], [3]], 1));
run(
  'SUMIFS([10,20,30], [1,#DIV/0!,1], 1)',
  runtime.fn_SUMIFS([[10], [20], [30]], [[1], [divZeroErr], [1]], 1),
);

console.log('\n=== Comparison Summary ===');
console.log('If all numbers match HF expected values, blank handling is correct.');
