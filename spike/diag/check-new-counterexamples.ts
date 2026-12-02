/**
 * Check new counterexamples
 */
import HyperFormula from 'hyperformula';
import { loadRuntime } from '../../test/support/runtime-loader.ts';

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

console.log('=== New Counterexamples ===\n');

// 2. COUNTIFS: [[[0,0],[0]],""]
console.log('2. COUNTIFS: criteriaRange=[[0,0],[0]], criteria=""');
const countifs_ours = toPlain(
  runtime.fn_COUNTIFS(toRuntimeValue([[0, 0], [0]]), toRuntimeValue('')),
);
console.log('   Ours:', JSON.stringify(countifs_ours));
console.log('   Note: Empty string criteria should match blank cells');
console.log();

// Let me check with HF
const hf = HyperFormula.buildFromArray([[0, 0], [0]], { licenseKey: 'gpl-v3' });
hf.setCellContents({ sheet: 0, col: 2, row: 0 }, [['=COUNTIFS(A1:B2,"")']]);
const countifs_hf = hf.getCellValue({ sheet: 0, col: 2, row: 0 });
console.log('   HF:', JSON.stringify(countifs_hf));
hf.destroy();

// 3. INDEX: [[[0],[{"value":"#DIV/0!"}]],1,1]
console.log('\n3. INDEX: array=[[0],[#DIV/0!]], rowNum=1, colNum=1');
const index_ours = toPlain(
  runtime.fn_INDEX(
    toRuntimeValue([[0], [{ value: '#DIV/0!' }]]),
    toRuntimeValue(1),
    toRuntimeValue(1),
  ),
);
console.log('   Ours:', JSON.stringify(index_ours));
console.log('   Note: Accessing [1,1] in a 2x1 array - should return 0 (first cell)');

const hf2 = HyperFormula.buildFromArray([[0], ['=1/0']], { licenseKey: 'gpl-v3' });
hf2.setCellContents({ sheet: 0, col: 1, row: 0 }, [['=INDEX(A1:A2,1,1)']]);
const index_hf = hf2.getCellValue({ sheet: 0, col: 1, row: 0 });
console.log('   HF:', JSON.stringify(index_hf));
hf2.destroy();

// 5. XLOOKUP: [[""],[""],{"value":"#DIV/0!"}]
console.log('\n5. XLOOKUP: lookupArray=[""], returnArray=[""], lookupValue=#DIV/0!');
const xlookup_ours = toPlain(
  runtime.fn_XLOOKUP(
    toRuntimeValue({ value: '#DIV/0!' }),
    toRuntimeValue([['']]),
    toRuntimeValue([['']]),
  ),
);
console.log('   Ours:', JSON.stringify(xlookup_ours));

const hf3 = HyperFormula.buildFromArray([['', '', '=1/0']], { licenseKey: 'gpl-v3' });
hf3.setCellContents({ sheet: 0, col: 3, row: 0 }, [['=XLOOKUP(C1,A1:A1,B1:B1)']]);
const xlookup_hf = hf3.getCellValue({ sheet: 0, col: 3, row: 0 });
console.log(
  '   HF:',
  xlookup_hf && typeof xlookup_hf === 'object' && 'value' in xlookup_hf
    ? JSON.stringify({ value: xlookup_hf.value })
    : JSON.stringify(xlookup_hf),
);
hf3.destroy();
