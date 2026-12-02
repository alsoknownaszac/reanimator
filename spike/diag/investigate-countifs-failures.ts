/**
 * Investigate the specific COUNTIFS failures
 */
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../../test/support/runtime-loader.js';

const hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
const sheetName = hf.addSheet('TestSheet');
const sheetId = hf.getSheetId(sheetName)!;
const runtime = loadRuntime();

function evaluateHF(formula: string, values: any[][]): any {
  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < 20; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < (values[r]?.length || 0); c++) {
      let val = values[r][c];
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

console.log('='.repeat(80));
console.log('FAILURE 1: Floating point tolerance');
console.log('='.repeat(80));
{
  // [[false,5.418710767129716e-185],[-9999999999.999968,4e-323,null,9999999999.999968,null],[3.5e-323]]
  // criteria: -9999999999.999973
  const criteriaRange = [
    [false, 5.418710767129716e-185],
    [-9999999999.999968, 4e-323, null, 9999999999.999968, null],
    [3.5e-323],
  ];
  const criteria = -9999999999.999973;

  console.log('criteriaRange:', JSON.stringify(criteriaRange));
  console.log('criteria:', criteria);

  // HF matches -9999999999.999968 against -9999999999.999973
  // Let's check the tolerance
  const v1 = -9999999999.999968;
  const v2 = -9999999999.999973;
  console.log('\nValue in range:', v1);
  console.log('Criteria:', v2);
  console.log('Difference:', Math.abs(v1 - v2));
  console.log('Relative diff:', Math.abs(v1 - v2) / Math.max(Math.abs(v1), Math.abs(v2)));

  // Test just this comparison in HF
  const formula1 = '=IF(A1=-9999999999.999973,1,0)';
  const data1 = [[-9999999999.999968]];
  console.log('\n=IF(A1=-9999999999.999973,1,0) where A1=-9999999999.999968:');
  console.log('HF result:', evaluateHF(formula1, data1));

  // Our result
  const ourResult = toPlain(
    runtime.fn_COUNTIFS(toRuntimeValue(criteriaRange), toRuntimeValue(criteria)),
  );
  console.log('\nOur COUNTIFS result:', ourResult);

  // Let's see what cells HF counts
  console.log('\nHF cell-by-cell check:');
  for (let r = 0; r < criteriaRange.length; r++) {
    for (let c = 0; c < (criteriaRange[r]?.length || 0); c++) {
      const val = criteriaRange[r][c];
      const checkFormula = `=IF(A1=${criteria},1,0)`;
      const checkResult = evaluateHF(checkFormula, [[val]]);
      console.log(`  Cell [${r}][${c}] = ${val} → HF check: ${checkResult}`);
    }
  }
}

console.log('\n' + '='.repeat(80));
console.log('FAILURE 2: Wildcard pattern "m="');
console.log('='.repeat(80));
{
  const criteriaRange = [
    ['Y,j', null, -3.883524487276756e-71],
    [false, -0.18773422999737835],
    [9.4e-323],
  ];
  const criteria = 'm=';

  console.log('criteriaRange:', JSON.stringify(criteriaRange));
  console.log('criteria:', JSON.stringify(criteria));

  // The criteria "m=" - does HF treat this as a wildcard?
  // In Excel, wildcards are *, ?, ~
  // But maybe HF has different behavior?

  const formula = '=COUNTIFS(A1:C3,"m=")';
  console.log('Formula:', formula);

  // Let me check what cells HF matches
  console.log('\nHF cell-by-cell check with COUNTIF:');
  for (let r = 0; r < criteriaRange.length; r++) {
    for (let c = 0; c < (criteriaRange[r]?.length || 0); c++) {
      const val = criteriaRange[r][c];
      const checkFormula = `=COUNTIF(A1:A1,"m=")`;
      const checkResult = evaluateHF(checkFormula, [[val]]);
      console.log(`  Cell [${r}][${c}] = ${JSON.stringify(val)} → HF COUNTIF: ${checkResult}`);
    }
  }

  // Test what "m=" matches in HF
  console.log('\nWhat does HF think "m=" matches?');
  console.log('  COUNTIF("test","m="):', evaluateHF('=COUNTIF(A1:A1,"m=")', [['test']]));
  console.log('  COUNTIF("m=","m="):', evaluateHF('=COUNTIF(A1:A1,"m=")', [['m=']]));
  console.log('  COUNTIF(null,"m="):', evaluateHF('=COUNTIF(A1:A1,"m=")', [[null]]));
  console.log('  COUNTIF(0,"m="):', evaluateHF('=COUNTIF(A1:A1,"m=")', [[0]]));

  // Maybe HF is treating jagged arrays differently
  console.log('\nFull range evaluation:');
  const fullResult = evaluateHF(formula, criteriaRange);
  console.log('HF COUNTIFS result:', fullResult);

  // Our result
  const ourResult = toPlain(
    runtime.fn_COUNTIFS(toRuntimeValue(criteriaRange), toRuntimeValue(criteria)),
  );
  console.log('Our COUNTIFS result:', ourResult);
}

console.log('\n' + '='.repeat(80));
console.log('JAGGED ARRAY INVESTIGATION');
console.log('='.repeat(80));
{
  // HF treats missing cells in jagged arrays as what?
  const jaggedRange = [['a', 'b', 'c'], ['d'], ['e', 'f']];
  console.log('Jagged range:', JSON.stringify(jaggedRange));

  // Set up in HF and check
  for (let r = 0; r < 20; r++) {
    for (let c = 0; c < 20; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
  for (let r = 0; r < jaggedRange.length; r++) {
    for (let c = 0; c < (jaggedRange[r]?.length || 0); c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[jaggedRange[r][c]]]);
    }
  }

  console.log('\nHF cells in A1:C3:');
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const val = hf.getCellValue({ sheet: sheetId, col: c, row: r });
      console.log(`  Cell [${r}][${c}] = ${JSON.stringify(val)}`);
    }
  }

  // Count blanks
  hf.setCellContents({ sheet: sheetId, col: 0, row: 5 }, [['=COUNTIFS(A1:C3,"")']]);
  const countBlanks = hf.getCellValue({ sheet: sheetId, col: 0, row: 5 });
  console.log('\nCOUNTIFS(A1:C3,"") =', countBlanks);

  // So HF counts the blank cells in the jagged array - that's 4 blanks (B2, C2, C3, plus padding)
  // Wait, but what happens in OUR implementation?
}
