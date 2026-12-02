#!/usr/bin/env tsx
/**
 * Verify P2 counterexamples with HyperFormula oracle
 * Shows minimal failing cases for SUMIFS, COUNTIFS, INDEX, MATCH, XLOOKUP
 */
import { HyperFormula } from 'hyperformula';
import { loadRuntime } from '../test/support/runtime-loader.js';

const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });
const sheetName = hf.addSheet('Sheet1');
const sheetId = hf.getSheetId(sheetName)!;
const runtime = loadRuntime();

function clearSheet() {
  const sheetSize = hf.getSheetDimensions(sheetId);
  for (let r = 0; r < sheetSize.height; r++) {
    for (let c = 0; c < sheetSize.width; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
}

function formatResult(val: any): string {
  if (val === null || val === undefined) return 'null';
  if (typeof val === 'object' && 'error' in val) return val.error;
  if (typeof val === 'object' && 'value' in val) return val.value;
  return String(val);
}

console.log('| Function | Formula | HF Result | Our Result | Verdict |');
console.log('|----------|---------|-----------|------------|---------|');

// 1. SUMIFS - shape mismatch is valid input, should return #VALUE!
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[841997]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[1]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 1 }, [[2]]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=SUMIFS(A1:A1,B1:B2,1)']]);
const sumifsHF = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });
const sumifsOurs = runtime.fn_SUMIFS([[841997]], [[1], [2]], 1);
console.log(
  `| SUMIFS | =SUMIFS(A1:A1,B1:B2,1) | ${formatResult(sumifsHF)} | ${formatResult(sumifsOurs)} | ${formatResult(sumifsHF) === formatResult(sumifsOurs) ? 'MATCH' : 'Different (bug if unequal)'} |`,
);

// 2. COUNTIFS - error in criteria_range should be skipped
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [['=1/0']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 3, row: 0 }, [['=COUNTIFS(A1:C1,0)']]);
const countifsHF = hf.getCellValue({ sheet: sheetId, col: 3, row: 0 });
const countifsOurs = runtime.fn_COUNTIFS([[{ error: '#DIV/0!' }, 0, 0]], 0);
console.log(
  `| COUNTIFS | =COUNTIFS(A1:C1,0) | ${formatResult(countifsHF)} | ${formatResult(countifsOurs)} | ${formatResult(countifsHF) === formatResult(countifsOurs) ? 'MATCH' : 'Different (bug if unequal)'} |`,
);

// 3. INDEX - out of range should return #REF! per Microsoft docs
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [['=VALUE("x")']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['a*c']]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=INDEX(A1:B1,2,2)']]);
const indexHF = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });
const indexOurs = runtime.fn_INDEX([[{ error: '#VALUE!' }, 'a*c']], 2, 2);
console.log(
  `| INDEX | =INDEX(A1:B1,2,2) | ${formatResult(indexHF)} | ${formatResult(indexOurs)} | Known diff: HF=#NUM!, Excel/we=#REF! per MS docs |`,
);

// 4. MATCH - boolean lookup with no coercion
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[0]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[1]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=MATCH(FALSE(),A1:A2,0)']]);
const matchHF = hf.getCellValue({ sheet: sheetId, col: 1, row: 0 });
const matchOurs = runtime.fn_MATCH(false, [[0], [1]], 0);
console.log(
  `| MATCH | =MATCH(FALSE(),A1:A2,0) | ${formatResult(matchHF)} | ${formatResult(matchOurs)} | ${formatResult(matchHF) === formatResult(matchOurs) ? 'MATCH' : 'Different (bug if unequal)'} |`,
);

// 5. XLOOKUP - error in lookup_value propagates
clearSheet();
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [['=""']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['=""']]);
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=XLOOKUP(NA(),A1:A1,B1:B1)']]);
const xlookupHF = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });
const xlookupOurs = runtime.fn_XLOOKUP({ error: '#N/A' }, [['']], [['']], undefined);
console.log(
  `| XLOOKUP | =XLOOKUP(NA(),"","") | ${formatResult(xlookupHF)} | ${formatResult(xlookupOurs)} | ${formatResult(xlookupHF) === formatResult(xlookupOurs) ? 'MATCH' : 'Different (bug if unequal)'} |`,
);
