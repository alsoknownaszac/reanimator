#!/usr/bin/env tsx
import { fn_MATCH, fn_XLOOKUP } from '../dist/domain/codegen/runtime.js';

console.log('=== MATCH(FALSE, [0,1], 0) ===');
const matchResult = fn_MATCH(false, [[0], [1]], 0);
console.log('Result:', matchResult);
console.log('Expected: 1 (FALSE coerces to 0, matches first element)');

console.log('\n=== MATCH(TRUE, [0,1], 0) ===');
const matchResult2 = fn_MATCH(true, [[0], [1]], 0);
console.log('Result:', matchResult2);
console.log('Expected: 2 (TRUE coerces to 1, matches second element)');

console.log('\n=== XLOOKUP with length mismatch ===');
const xlookupResult = fn_XLOOKUP(
  'abc',
  [[32819], ['abc'], [0], ['abc'], [6615], [' 7 '], [{ error: '#DIV/0!' }], ['abc']],
  [[0], ['abc'], [3], ['12']],
  { error: '#VALUE!' },
);
console.log('Result:', xlookupResult);
console.log('Expected: #VALUE! (8 lookup items vs 4 return items)');
