/**
 * Check specific property test failures against HyperFormula
 */
import * as runtime from '../../src/domain/codegen/runtime.js';
import { HyperFormula } from 'hyperformula';

function toPlain(v: any): any {
  if (v && typeof v === 'object' && 'value' in v) {
    return v;
  }
  if (typeof v === 'number' && !Number.isFinite(v)) {
    if (Number.isNaN(v)) return { value: '#NUM!' };
    if (v === Infinity) return { value: '#NUM!' };
    if (v === -Infinity) return { value: '#NUM!' };
  }
  return v;
}

function toRuntimeValue(v: any): any {
  if (Array.isArray(v)) {
    return v.map((row) => (Array.isArray(row) ? row.map(toRuntimeValue) : toRuntimeValue(row)));
  }
  if (v && typeof v === 'object' && 'value' in v && typeof v.value === 'string') {
    return runtime.newError(v.value as any);
  }
  return v;
}

function evaluateHF(formula: string, grid: any[][]): any {
  const hf = HyperFormula.buildFromArray(grid, { licenseKey: 'gpl-v3' });
  const sheetId = 0;
  hf.setCellContents({ sheet: sheetId, col: 0, row: grid.length }, [[formula]]);
  const result = hf.getCellValue({ sheet: sheetId, col: 0, row: grid.length });
  hf.destroy();

  if (result && typeof result === 'object' && 'type' in result && result.type === 'ERROR') {
    return { value: result.value };
  }
  return result;
}

console.log('=== Property Test Failures ===\n');

// 1. SUMIFS: [[[0]],[[false]],false]
{
  const sumRange = [[0]];
  const criteriaRange = [[false]];
  const criteria = false;

  console.log('1. SUMIFS: sumRange=[[0]], criteriaRange=[[false]], criteria=false');

  // Build HF formula
  const formula = '=SUMIFS(A1:A1,B1:B1,FALSE)';
  const grid = [[0, false]];
  const hfResult = evaluateHF(formula, grid);
  console.log('  HF result:', hfResult);

  const ourResult = toPlain(
    runtime.fn_SUMIFS(
      toRuntimeValue(sumRange),
      toRuntimeValue(criteriaRange),
      toRuntimeValue(criteria),
    ),
  );
  console.log('  Our result:', ourResult);
  console.log('  Match:', JSON.stringify(ourResult) === JSON.stringify(hfResult) ? 'YES' : 'NO');
  console.log();
}

// 2. COUNTIFS: [[[null]],0]
{
  const criteriaRange = [[null]];
  const criteria = 0;

  console.log('2. COUNTIFS: criteriaRange=[[null]], criteria=0');

  const formula = '=COUNTIFS(A1:A1,0)';
  const grid = [[null]];
  const hfResult = evaluateHF(formula, grid);
  console.log('  HF result:', hfResult);

  const ourResult = toPlain(
    runtime.fn_COUNTIFS(toRuntimeValue(criteriaRange), toRuntimeValue(criteria)),
  );
  console.log('  Our result:', ourResult);
  console.log('  Match:', JSON.stringify(ourResult) === JSON.stringify(hfResult) ? 'YES' : 'NO');
  console.log();
}

// 3. INDEX: [[[{"value":"#DIV/0!"}]],1,2]
{
  const array = [[{ value: '#DIV/0!' }]];
  const rowNum = 1;
  const colNum = 2;

  console.log('3. INDEX: array=[[#DIV/0!]], rowNum=1, colNum=2');

  const formula = '=INDEX(A1:A1,1,2)';
  const grid = [[runtime.newError('#DIV/0!')]];
  const hfResult = evaluateHF(formula, grid);
  console.log('  HF result:', hfResult);

  const ourResult = toPlain(
    runtime.fn_INDEX(toRuntimeValue(array), toRuntimeValue(rowNum), toRuntimeValue(colNum)),
  );
  console.log('  Our result:', ourResult);
  console.log('  Match:', JSON.stringify(ourResult) === JSON.stringify(hfResult) ? 'YES' : 'NO');
  console.log();
}

// 4. MATCH: [[0],false]
{
  const lookupArray = [0];
  const lookupValue = false;

  console.log('4. MATCH: lookupArray=[0], lookupValue=false');

  const formula = '=MATCH(FALSE,A1:A1,0)';
  const grid = [[0]];
  const hfResult = evaluateHF(formula, grid);
  console.log('  HF result:', hfResult);

  const ourResult = toPlain(
    runtime.fn_MATCH(toRuntimeValue(lookupValue), toRuntimeValue(lookupArray), toRuntimeValue(0)),
  );
  console.log('  Our result:', ourResult);
  console.log('  Match:', JSON.stringify(ourResult) === JSON.stringify(hfResult) ? 'YES' : 'NO');
  console.log();
}

// 5. XLOOKUP: [[""],[""],{"value":"#DIV/0!"}]
{
  const lookupArray = [''];
  const returnArray = [''];
  const lookupValue = { value: '#DIV/0!' };

  console.log('5. XLOOKUP: lookupArray=[""], returnArray=[""], lookupValue=#DIV/0!');

  const formula = '=XLOOKUP(C1,A1:A1,B1:B1)';
  const grid = [['', '', runtime.newError('#DIV/0!')]];
  const hfResult = evaluateHF(formula, grid);
  console.log('  HF result:', hfResult);

  const ourResult = toPlain(
    runtime.fn_XLOOKUP(
      toRuntimeValue(lookupValue),
      toRuntimeValue(lookupArray),
      toRuntimeValue(returnArray),
    ),
  );
  console.log('  Our result:', ourResult);
  console.log('  Match:', JSON.stringify(ourResult) === JSON.stringify(hfResult) ? 'YES' : 'NO');
  console.log();
}
